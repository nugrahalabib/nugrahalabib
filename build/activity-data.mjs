// Collects the numbers for "Six months of shipping" (heatmap) and "Behind the private repos"
// from the GitHub API and writes build/activity-data.json.
//
// The contribution calendar is public (private work shows as counts), so any token reads it.
// Pull request totals include private repositories, so they are refreshed only when
// PROFILE_TOKEN belongs to the owner (locally: the gh login); otherwise the last totals are kept.
// Run: node build/activity-data.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOGIN, OWNER_TOKEN, api, graphql, ownerAccess } from './lib/github.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'activity-data.json');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HEAT_WEEKS = 26;
const previous = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;

const q = `{user(login:"${LOGIN}"){contributionsCollection{restrictedContributionsCount contributionCalendar{totalContributions weeks{contributionDays{date contributionCount weekday}}}}}}`;
const cc = (await graphql(q)).user.contributionsCollection;
const days = cc.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
const total = cc.contributionCalendar.totalContributions;
const privateCount = cc.restrictedContributionsCount;

const byMonth = new Map();
for (const d of days) {
  const key = d.date.slice(0, 7);
  byMonth.set(key, (byMonth.get(key) ?? 0) + d.contributionCount);
}
const months = [...byMonth.entries()].slice(-12).map(([k, v]) => ({ label: MONTHS[Number(k.slice(5)) - 1], total: v }));

function longestRun(list, count) {
  let longest = 0;
  let run = 0;
  for (const d of list) {
    run = count(d) > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}
const longest = longestRun(days, (d) => d.contributionCount);
const active = days.filter((d) => d.contributionCount > 0).length;

// The last 26 weeks, day by day, for the heatmap at the top of the profile.
const heatWeeks = cc.contributionCalendar.weeks.slice(-HEAT_WEEKS)
  .map((w) => w.contributionDays.map((d) => ({ date: d.date, weekday: d.weekday, count: d.contributionCount })));
const heatDays = heatWeeks.flat();
const heatActive = heatDays.filter((d) => d.count > 0);
// Colour levels split the active days into quarters, the way GitHub does.
const sorted = heatActive.map((d) => d.count).sort((a, b) => a - b);
const quantile = (p) => sorted[Math.floor(p * (sorted.length - 1))] ?? 0;
const heatmap = {
  from: heatDays[0].date,
  to: heatDays[heatDays.length - 1].date,
  total: heatDays.reduce((sum, d) => sum + d.count, 0),
  days: heatDays.length,
  active: heatActive.length,
  longest: longestRun(heatDays, (d) => d.count),
  busiest: heatDays.reduce((a, b) => (b.count > a.count ? b : a)),
  thresholds: [quantile(0.25), quantile(0.5), quantile(0.75)],
  weeks: heatWeeks,
};

const since = days[0].date;
const until = days[days.length - 1].date;
let prs = previous?.prs ?? null;
if (await ownerAccess()) {
  const search = async (extra) =>
    (await api(`search/issues?q=author:${LOGIN}+is:pr${extra}+created:${since}..${until}&per_page=1`, OWNER_TOKEN)).total_count;
  prs = { opened: await search(''), merged: await search('+is:merged'), updated: until };
}
if (!prs) throw new Error('No pull request totals yet: run once with PROFILE_TOKEN or the owner gh login');

const data = {
  updated: until,
  subtitle: 'Most of my work lives in private company repositories. Real numbers from GitHub.',
  period: `${since} to ${until}`,
  stats: [
    { value: total.toLocaleString('en-US'), label: 'contributions in', label2: 'the last 12 months' },
    { value: `${Math.round((privateCount / total) * 100)}%`, label: 'of them in private', label2: `repositories (${privateCount.toLocaleString('en-US')})` },
    { value: String(prs.opened), label: 'pull requests opened,', label2: `${prs.merged} merged` },
    { value: String(active), label: 'active days, longest', label2: `streak ${longest} days` },
  ],
  months,
  products: ['Spead AI', 'Spead AI Pro', 'AgentBuff', 'HC Platform', 'Q-NEXUS', 'DashPro', 'Kasir POS', 'Buff Your Money', 'KostCloud', 'Smart Home'],
  prs,
  heatmap,
};
writeFileSync(OUT, `${JSON.stringify(data, null, 2)}\n`);
console.log(JSON.stringify({ total, privateCount, prs, active, longest, heat: `${heatmap.from}..${heatmap.to} ${heatmap.total}` }));
