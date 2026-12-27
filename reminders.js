/*
 * reminders.js - FinTwin reminders.
 * A web page can't wake the phone when it's closed, so reminders go into the person's own calendar
 * (Google Calendar link, or a calendar file for any phone calendar) and show inside the app when it's opened.
 *   dueSoon(upcoming, today, days)  -> payments due within `days` (or overdue), soonest first
 *   nextMonth(iso)                  -> same day next month (31 Jan -> 28/29 Feb)
 *   gcalLink(ev) / ics(ev)          -> calendar links/files; ev = {title, date, details, monthly, daily, time}
 */
(function (root) {
  "use strict";
  const pad = n => String(n).padStart(2, "0");
  const toDate = iso => { const [y, m, d] = String(iso).split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const iso = dt => `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
  const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);
  const compact = s => s.replace(/-/g, "");

  function dueSoon(upcoming, today, days) {
    return (upcoming || [])
      .map(u => ({ ...u, daysLeft: daysBetween(today, u.due) }))
      .filter(u => u.daysLeft <= (days == null ? 3 : days))
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }

  function nextMonth(d) {
    const [y, m, day] = String(d).split("-").map(Number);
    const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
    const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
    return `${ny}-${pad(nm)}-${pad(Math.min(day, last))}`;
  }

  // Google Calendar "add event" page (all-day event, or a timed daily one)
  function gcalLink(ev) {
    const p = new URLSearchParams();
    p.set("action", "TEMPLATE");
    p.set("text", ev.title);
    if (ev.time) {
      const [h, mi] = ev.time.split(":").map(Number), start = `${compact(ev.date)}T${pad(h)}${pad(mi)}00`;
      const endMin = h * 60 + mi + 10, end = `${compact(ev.date)}T${pad(Math.floor(endMin / 60) % 24)}${pad(endMin % 60)}00`;
      p.set("dates", `${start}/${end}`);
      p.set("ctz", "Asia/Kolkata");
    } else {
      p.set("dates", `${compact(ev.date)}/${compact(iso(new Date(toDate(ev.date).getTime() + 86400000)))}`);
    }
    if (ev.details) p.set("details", ev.details);
    if (ev.monthly) p.set("recur", "RRULE:FREQ=MONTHLY");
    if (ev.daily) p.set("recur", "RRULE:FREQ=DAILY");
    return "https://calendar.google.com/calendar/render?" + p.toString();
  }

  // A calendar file (.ics) that any phone calendar can open, with alerts built in
  function ics(ev) {
    const esc = s => String(s || "").replace(/[\\,;]/g, m => "\\" + m).replace(/\n/g, "\\n");
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const uid = `${compact(ev.date)}-${Math.random().toString(36).slice(2, 10)}@fintwin`;
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FinTwin//Reminders//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT", `UID:${uid}`, `DTSTAMP:${stamp}`];
    if (ev.time) {
      const [h, mi] = ev.time.split(":").map(Number);
      lines.push(`DTSTART;TZID=Asia/Kolkata:${compact(ev.date)}T${pad(h)}${pad(mi)}00`, `DURATION:PT10M`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compact(ev.date)}`, `DTEND;VALUE=DATE:${compact(iso(new Date(toDate(ev.date).getTime() + 86400000)))}`);
    }
    if (ev.monthly) lines.push("RRULE:FREQ=MONTHLY");
    if (ev.daily) lines.push("RRULE:FREQ=DAILY");
    lines.push(`SUMMARY:${esc(ev.title)}`);
    if (ev.details) lines.push(`DESCRIPTION:${esc(ev.details)}`);
    const alarm = trig => ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(ev.title)}`, `TRIGGER:${trig}`, "END:VALARM"];
    if (ev.time) lines.push(...alarm("PT0M"));
    else lines.push(...alarm("-PT15H"), ...alarm("PT9H"));   // 9 am the day before, and 9 am on the day
    lines.push("END:VEVENT", "END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }

  const Reminders = { dueSoon, nextMonth, gcalLink, ics, daysBetween };
  root.Reminders = Reminders;
  if (typeof module !== "undefined" && module.exports) module.exports = Reminders;
})(typeof window !== "undefined" ? window : globalThis);
