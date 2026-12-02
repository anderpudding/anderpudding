// Generates a contribution-activity area chart (last 31 days) as dark + light SVGs.
// Usage: GITHUB_TOKEN=... GITHUB_USER=name node scripts/activity-graph.mjs [outDir]
import { mkdirSync, writeFileSync } from "node:fs";

const token = process.env.GITHUB_TOKEN;
const user = process.env.GITHUB_USER;
const out = process.argv[2] ?? "dist";
if (!token || !user) throw new Error("GITHUB_TOKEN and GITHUB_USER are required");

const DAYS = 31;
const to = new Date();
const from = new Date(to.getTime() - (DAYS - 1) * 864e5);

const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    query: `query($u:String!,$f:DateTime!,$t:DateTime!){user(login:$u){contributionsCollection(from:$f,to:$t){contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}`,
    variables: { u: user, f: from.toISOString(), t: to.toISOString() },
  }),
});
const json = await res.json();
if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? res.statusText));

const days = json.data.user.contributionsCollection.contributionCalendar.weeks
  .flatMap((w) => w.contributionDays)
  .sort((a, b) => a.date.localeCompare(b.date))
  .slice(-DAYS);

const W = 900, H = 300, L = 56, R = 24, T = 64, B = 48;
const max = Math.max(4, ...days.map((d) => d.contributionCount));
const niceMax = Math.ceil(max / 4) * 4;
const x = (i) => L + (i * (W - L - R)) / (days.length - 1);
const y = (v) => T + (1 - v / niceMax) * (H - T - B);
const pts = days.map((d, i) => [x(i), y(d.contributionCount)]);

// Catmull-Rom -> cubic bezier for a smooth line
const smooth = pts.map((p, i) => {
  if (i === 0) return `M${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  const p0 = pts[i - 2] ?? pts[i - 1], p1 = pts[i - 1], p2 = p, p3 = pts[i + 1] ?? p;
  const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
  const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
  const cl = (v) => Math.min(H - B, Math.max(T, v));
  return `C${c1[0].toFixed(1)},${cl(c1[1]).toFixed(1)} ${c2[0].toFixed(1)},${cl(c2[1]).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
}).join(" ");
const area = `${smooth} L${x(days.length - 1).toFixed(1)},${H - B} L${L},${H - B} Z`;

const fmt = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const total = days.reduce((s, d) => s + d.contributionCount, 0);

const theme = {
  dark: { bg: "#24283B", grid: "#9ECE6A22", text: "#9AA5CE", title: "#C0CAF5", accent: "#9ECE6A", dot: "#C0CAF5" },
  light: { bg: "#F6F8FA", grid: "#2F6B1F22", text: "#57606A", title: "#1F2328", accent: "#5E9A2E", dot: "#1F2328" },
};

function svg(t) {
  const ticks = [0, 1, 2, 3, 4].map((k) => (niceMax * k) / 4);
  const grid = ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${t.grid}"/><text x="${L - 12}" y="${y(v) + 4}" text-anchor="end" fill="${t.text}" font-size="12">${v}</text>`).join("");
  const labels = days.map((d, i) => (i % 5 === 0 || i === days.length - 1) ? `<text x="${x(i)}" y="${H - B + 24}" text-anchor="middle" fill="${t.text}" font-size="12">${fmt(d.date)}</text>` : "").join("");
  const dots = pts.map((p, i) => days[i].contributionCount ? `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.5" fill="${t.dot}" stroke="${t.accent}" stroke-width="2"/>` : "").join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.accent}" stop-opacity=".45"/><stop offset="1" stop-color="${t.accent}" stop-opacity="0"/></linearGradient></defs>
<rect width="${W}" height="${H}" rx="14" fill="${t.bg}"/>
<text x="${L}" y="38" fill="${t.title}" font-size="18" font-weight="700">Contribution Activity</text>
<text x="${W - R}" y="38" text-anchor="end" fill="${t.accent}" font-size="13">${total} contributions · last ${DAYS} days</text>
${grid}${labels}
<path d="${area}" fill="url(#g)"/>
<path d="${smooth}" fill="none" stroke="${t.accent}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
${dots}
</svg>`;
}

mkdirSync(out, { recursive: true });
writeFileSync(`${out}/activity-dark.svg`, svg(theme.dark));
writeFileSync(`${out}/activity-light.svg`, svg(theme.light));
console.log(`Wrote ${out}/activity-{dark,light}.svg (${total} contributions)`);
