// Prints today's date twice: Gregorian (24.11.2026) and Hebrew in letters (י״ד כסלו תשפ״ז).
// Usage: node hebrew-date.mjs            → today
//        node hebrew-date.mjs 2026-11-24 → a given day
// Hebrew dates are written without "ב" (Ruth's rule): "ט״ו חשוון", not "ט״ו בחשוון".

const arg = process.argv[2];
const d = arg ? new Date(`${arg}T12:00:00`) : new Date();

const parts = new Intl.DateTimeFormat("he-IL-u-ca-hebrew", { day: "numeric", month: "long", year: "numeric" })
  .formatToParts(d);
const day = Number(parts.find((p) => p.type === "day").value);
const year = Number(parts.find((p) => p.type === "year").value);
const month = parts.find((p) => p.type === "month").value.replace(/^ב/, "");

function letters(n) {
  const units = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"];
  const tens = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"];
  const hundreds = ["", "ק", "ר", "ש", "ת", "תק", "תר", "תש", "תת", "תתק"];
  let s = hundreds[Math.floor(n / 100)];
  let rest = n % 100;
  if (rest === 15) s += "טו";
  else if (rest === 16) s += "טז";
  else s += tens[Math.floor(rest / 10)] + units[rest % 10];
  return s.length === 1 ? `${s}׳` : `${s.slice(0, -1)}״${s.slice(-1)}`;
}

const dd = String(d.getDate()).padStart(2, "0");
const mm = String(d.getMonth() + 1).padStart(2, "0");
console.log(`${dd}.${mm}.${d.getFullYear()}`);
console.log(`${letters(day)} ${month} ${letters(year % 1000)}`);
