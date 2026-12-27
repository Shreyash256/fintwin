/*
 * reader.js - opens a bank statement file in the browser.
 * PDF (also password-protected), Excel .xlsx, "Excel" files that are really
 * web pages, and CSV. Everything stays on the person's device.
 * Returns { rows } for tables or { lines, text } for PDFs.
 */
(function (root) {
  "use strict";

  const fail = (code, message) => Object.assign(new Error(message), { code });

  async function readFile(file, opts) {
    opts = opts || {};
    if (file.size > 25 * 1024 * 1024) throw fail("too_big", "That file is over 25 MB.");
    const buf = await file.arrayBuffer();
    const b = new Uint8Array(buf.slice(0, 8));
    if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return readPdf(buf, opts.password);
    if (b[0] === 0x50 && b[1] === 0x4b) return { rows: await readXlsx(buf) };
    if (b[0] === 0xd0 && b[1] === 0xcf) throw fail("old_xls", "Old .xls format");
    const text = new TextDecoder("utf-8").decode(buf);
    if (/<table/i.test(text.slice(0, 200000))) return { rows: readHtmlTable(text) };
    return { rows: root.Statement.csvRows(text), text };
  }

  // ------------------------------------------------------------ PDF
  async function readPdf(buf, password) {
    let pdfjs;
    try {
      pdfjs = await import(new URL("lib/pdf.min.mjs", document.baseURI).href);
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("lib/pdf.worker.min.mjs", document.baseURI).href;
    } catch (e) { throw fail("no_pdf", "The PDF reader couldn't load."); }
    let doc, task;
    try {
      task = pdfjs.getDocument({ data: new Uint8Array(buf), password: password || undefined, isEvalSupported: false });
      doc = await task.promise;
    } catch (e) {
      if (e && e.name === "PasswordException") throw fail(e.code === 2 ? "wrong_password" : "need_password", "Password needed");
      throw fail("bad_pdf", "Couldn't open that PDF.");
    }
    const lines = [];
    for (let p = 1; p <= Math.min(doc.numPages, 60); p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const items = content.items.filter(i => i.str && i.str.trim())
        .map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0 }))
        .sort((a, b) => (Math.abs(b.y - a.y) > 3 ? b.y - a.y : a.x - b.x));
      let cur = null;
      for (const it of items) {
        if (!cur || Math.abs(cur.y - it.y) > 3) { cur = { y: it.y, parts: [it] }; lines.push(cur); }
        else cur.parts.push(it);
      }
    }
    const text = lines.map(l => l.parts.sort((a, b) => a.x - b.x).map(p => p.s.trim()).join("  ")).filter(Boolean);
    try { await (task.destroy ? task.destroy() : doc.destroy()); } catch (e) { /* already closed */ }
    return { lines: text, text: text.join("\n") };
  }

  // ------------------------------------------------------------ Excel (.xlsx is a zip of XML files)
  async function inflate(bytes) {
    if (typeof DecompressionStream === "undefined") throw fail("no_xlsx", "This browser can't open Excel files.");
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function unzip(buf) {
    const v = new DataView(buf), u8 = new Uint8Array(buf), files = {};
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) {
      if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw fail("bad_xlsx", "Not a valid Excel file.");
    let p = v.getUint32(eocd + 16, true);
    const count = v.getUint16(eocd + 10, true);
    for (let n = 0; n < count; n++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
      const nameLen = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), comment = v.getUint16(p + 32, true);
      const local = v.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u8.slice(p + 46, p + 46 + nameLen));
      files[name] = { method, size, local };
      p += 46 + nameLen + extra + comment;
    }
    return async name => {
      const f = files[name];
      if (!f) return null;
      const start = f.local + 30 + v.getUint16(f.local + 26, true) + v.getUint16(f.local + 28, true);
      const data = u8.slice(start, start + f.size);
      const out = f.method === 8 ? await inflate(data) : data;
      return new TextDecoder("utf-8").decode(out);
    };
  }

  const colIndex = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

  async function readXlsx(buf) {
    const get = await unzip(buf);
    const xml = s => new DOMParser().parseFromString(s, "application/xml");
    const shared = [];
    const ss = await get("xl/sharedStrings.xml");
    if (ss) xml(ss).querySelectorAll("si").forEach(si => shared.push([...si.querySelectorAll("t")].map(t => t.textContent).join("")));
    let sheet = await get("xl/worksheets/sheet1.xml");
    if (!sheet) throw fail("bad_xlsx", "No sheet found in that Excel file.");
    const rows = [];
    xml(sheet).querySelectorAll("sheetData > row").forEach(r => {
      const row = [];
      r.querySelectorAll("c").forEach(c => {
        const i = colIndex(c.getAttribute("r") || "A"), t = c.getAttribute("t"), vEl = c.querySelector("v");
        let val = vEl ? vEl.textContent : "";
        if (t === "s") val = shared[+val] || "";
        else if (t === "inlineStr") val = [...c.querySelectorAll("t")].map(x => x.textContent).join("");
        else if (t !== "str" && val !== "" && !isNaN(+val)) val = +val;
        row[i] = val;
      });
      rows.push(Array.from(row, x => (x === undefined ? "" : x)));
    });
    return rows;
  }

  function readHtmlTable(text) {
    const doc = new DOMParser().parseFromString(text, "text/html");
    return [...doc.querySelectorAll("tr")].map(tr => [...tr.querySelectorAll("th,td")].map(td => td.textContent.replace(/\s+/g, " ").trim()));
  }

  root.Reader = { readFile };
})(window);
