// Builds assets/heatmap.svg from your GitHub contribution calendar.
// Runs in GitHub Actions (Node 20+, no dependencies).
import { writeFileSync, mkdirSync } from "node:fs";

const LOGIN = process.env.LOGIN;
const TOKEN = process.env.GITHUB_TOKEN;
const OUT = process.env.OUT || "assets/heatmap.svg";

const LEVEL_COLORS = {
  NONE: "#161b22",
  FIRST_QUARTILE: "#0e4429",
  SECOND_QUARTILE: "#006d32",
  THIRD_QUARTILE: "#26a641",
  FOURTH_QUARTILE: "#39d353",
};

async function fetchCalendar() {
  const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{
    totalContributions weeks{contributionDays{date contributionCount contributionLevel weekday}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { login: LOGIN } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
  return json.data.user.contributionsCollection.contributionCalendar;
}

function mockCalendar() {
  const weeks = [];
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - 364 - start.getUTCDay());
  const levels = Object.keys(LEVEL_COLORS);
  let total = 0;
  for (let w = 0; w < 53; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start);
      date.setUTCDate(start.getUTCDate() + w * 7 + d);
      const lvl = Math.random() < 0.35 ? 0 : 1 + Math.floor(Math.random() * 4);
      const count = lvl * 3;
      total += count;
      days.push({ date: date.toISOString().slice(0, 10), contributionCount: count, contributionLevel: levels[lvl], weekday: d });
    }
    weeks.push({ contributionDays: days });
  }
  return { totalContributions: total, weeks };
}

const fmt = (n) => (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "k" : String(n));
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function render(cal) {
  const CELL = 11, STEP = 14, LEFT = 44, TOP = 66, PAD = 20;
  const weeks = cal.weeks;
  const width = LEFT + weeks.length * STEP + PAD;
  const height = TOP + 7 * STEP + 40;
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const font = `font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif"`;

  // Month labels: one per month change, dropped when the next one is < 3 weeks away.
  const monthOf = (w) => new Date(w.contributionDays[0].date + "T00:00:00Z").getUTCMonth();
  const starts = [];
  weeks.forEach((w, wi) => { if (wi === 0 || monthOf(w) !== monthOf(weeks[wi - 1])) starts.push(wi); });
  let monthLabels = "";
  starts.forEach((wi, i) => {
    const next = i + 1 < starts.length ? starts[i + 1] : weeks.length;
    if (next - wi < 3) return;
    monthLabels += `<text x="${LEFT + wi * STEP}" y="${TOP - 8}" fill="#7d8590" font-size="10" ${font}>${months[monthOf(weeks[wi])]}</text>`;
  });

  let cells = "";
  weeks.forEach((week, wi) => {
    const x = LEFT + wi * STEP;
    for (const day of week.contributionDays) {
      const y = TOP + day.weekday * STEP;
      const fill = LEVEL_COLORS[day.contributionLevel] || LEVEL_COLORS.NONE;
      const s = day.contributionCount === 1 ? "" : "s";
      cells += `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${fill}"><title>${day.contributionCount} contribution${s} on ${day.date}</title></rect>`;
    }
  });

  const dayLabels = [[1, "Mon"], [3, "Wed"], [5, "Fri"]]
    .map(([d, t]) => `<text x="${LEFT - 8}" y="${TOP + d * STEP + 9}" text-anchor="end" fill="#7d8590" font-size="10" ${font}>${t}</text>`)
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="8" fill="#0d1117" stroke="#30363d"/>
<text x="${PAD}" y="32" fill="#e6edf3" font-size="15" font-weight="600" ${font}>Contributions</text>
<text x="${width - PAD}" y="32" text-anchor="end" fill="#7d8590" font-size="12" ${font}>Total Contributions: ${esc(fmt(cal.totalContributions))}</text>
${monthLabels}${dayLabels}${cells}
<text x="${PAD}" y="${height - 14}" fill="#7d8590" font-size="10" ${font}>Last 52 weeks of activity</text>
</svg>`;
}

const cal = process.env.MOCK ? mockCalendar() : await fetchCalendar();
mkdirSync(OUT.split("/").slice(0, -1).join("/") || ".", { recursive: true });
writeFileSync(OUT, render(cal));
console.log(`Wrote ${OUT} (${cal.totalContributions} contributions)`);
