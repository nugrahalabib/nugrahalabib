// "What I build with": every language GitHub detects in my repositories, private ones
// included, and the tools found in their package files, grouped by kind. Data is
// stack-data.json, written by build/stack-data.mjs and refreshed by the profile workflow.
import { MONO, SANS } from '../lib/fonts.mjs';
import { document, esc, measure, surface } from '../lib/svg.mjs';
import { CATEGORIES, TECH } from '../stack-catalog.mjs';

const W = 1200;
const PAD = 64;
const INNER = W - 2 * PAD;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LANG_COLS = 4;
const LANG_ROW = 34;
const CAT_W = 214;
const CHIP_H = 36;
const CHIP_GAP = 8;

// GitHub's own language colours (linguist), so the bar reads like the one on every repo page.
const LANG_COLORS = {
  TypeScript: '#3178c6', JavaScript: '#f1e05a', Python: '#3572A5', CSS: '#663399', Rust: '#dea584',
  Shell: '#89e051', PHP: '#4F5D95', Blade: '#f7523f', Cython: '#fedf5b', HTML: '#e34c26', C: '#555555',
  PLpgSQL: '#336790', XSLT: '#EB8CEB', Astro: '#ff5a03', PowerShell: '#012456', Go: '#00ADD8',
  Dockerfile: '#384d54', 'C++': '#f34b7d', Swift: '#F05138', MDX: '#fcb32c', Batchfile: '#C1F12E',
  SCSS: '#c6538c', Kotlin: '#A97BFF', Java: '#b07219', Vue: '#41b883', Svelte: '#ff3e00',
  'Jupyter Notebook': '#DA5B0B', Dart: '#00B4AB', Ruby: '#701516', 'C#': '#178600', Lua: '#000080',
  Makefile: '#427819', Nix: '#7e7eff', Hack: '#878787', TSQL: '#e38c00', Svg: '#ff9900',
};
const OTHER = { dark: '#5a5a63', light: '#b8b8bf' };

const merge = (a = {}, b = {}) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = (out[k] ?? 0) + v;
  return out;
};
const pct = (share) => (share >= 0.1 ? `${share.toFixed(1)}%` : '<0.1%');
const longDate = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}`;

/** Totals across public and private repositories, sorted the way the panel shows them. */
export function stackTotals(d) {
  const bytes = merge(d.public.bytes, d.private.bytes);
  const total = Object.values(bytes).reduce((a, b) => a + b, 0) || 1;
  const languages = Object.entries(bytes)
    .map(([name, b]) => ({ name, share: (b / total) * 100 }))
    .sort((a, b) => b.share - a.share);
  const counts = merge(d.public.tech, d.private.tech);
  const groups = CATEGORIES.map((cat) => ({
    cat,
    items: TECH.filter((t) => t.cat === cat && counts[t.name])
      .map((t) => ({ name: t.name, count: counts[t.name] }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
  })).filter((g) => g.items.length);
  const tools = groups.reduce((n, g) => n + g.items.length, 0);
  return { languages, groups, tools, repos: d.public.repos + d.private.repos };
}

function header(t) {
  const items = [
    { value: String(t.languages.length), label: 'languages', label2: 'in my code' },
    { value: String(t.tools), label: 'tools and', label2: 'frameworks' },
    { value: String(t.repos), label: 'repositories', label2: 'counted' },
  ];
  const colW = 148;
  const x0 = W - PAD - colW * items.length + 20;
  return items.map((s, i) => {
    const x = x0 + i * colW;
    return `<text class="v" x="${x}" y="88">${esc(s.value)}</text><text class="l" x="${x + 1}" y="114">${esc(s.label)}</text><text class="l" x="${x + 1}" y="133">${esc(s.label2)}</text>`;
  });
}

function languageBar(theme, languages, y) {
  const shown = languages.filter((l) => l.share >= 0.6);
  const rest = languages.filter((l) => l.share < 0.6).reduce((n, l) => n + l.share, 0);
  const parts = [...shown.map((l) => ({ color: LANG_COLORS[l.name] ?? OTHER[theme.name], share: l.share })), { color: OTHER[theme.name], share: rest }]
    .filter((p) => p.share > 0);
  const h = 16;
  let x = PAD;
  const rects = parts.map((p, i) => {
    const w = (p.share / 100) * INNER;
    const gap = i < parts.length - 1 ? 2 : 0;
    const rect = `<rect x="${x.toFixed(1)}" y="${y}" width="${Math.max(w - gap, 1).toFixed(1)}" height="${h}" fill="${p.color}"/>`;
    x += w;
    return rect;
  });
  return [
    `<defs><clipPath id="lb"><rect x="${PAD}" y="${y}" width="${INNER}" height="${h}" rx="${h / 2}"/></clipPath></defs>`,
    `<g clip-path="url(#lb)"><g class="grow">${rects.join('')}</g></g>`,
  ].join('');
}

function languageGrid(theme, languages, y) {
  const colW = INNER / LANG_COLS;
  return languages.map((l, i) => {
    const col = i % LANG_COLS;
    const row = Math.floor(i / LANG_COLS);
    const x = PAD + col * colW;
    const cy = y + row * LANG_ROW;
    const color = LANG_COLORS[l.name] ?? OTHER[theme.name];
    const delay = (0.35 + i * 0.03).toFixed(2);
    return `<g class="in" style="animation-delay:${delay}s">` +
      `<circle cx="${x + 7}" cy="${cy - 5}" r="6" fill="${color}" stroke="${theme.border}"/>` +
      `<text class="n" x="${x + 22}" y="${cy}">${esc(l.name)}</text>` +
      `<text class="p" x="${(x + colW - 28).toFixed(1)}" y="${cy}" text-anchor="end">${esc(pct(l.share))}</text></g>`;
  });
}

function chip(theme, item, x, y, delay) {
  const nameW = measure(item.name, 'inter-500', 15);
  const countW = measure(String(item.count), 'mono-500', 13);
  const w = 16 + nameW + 9 + countW + 14;
  const fill = theme.name === 'dark' ? '#2b2b31' : '#ffffff';
  return {
    w,
    markup: `<g class="in" style="animation-delay:${delay}s">` +
      `<rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${CHIP_H}" rx="${CHIP_H / 2}" fill="${fill}" stroke="${theme.border}"/>` +
      `<text class="c" x="${(x + 16).toFixed(1)}" y="${y + 23}">${esc(item.name)}</text>` +
      `<text class="cn" x="${(x + 16 + nameW + 9).toFixed(1)}" y="${y + 23}">${item.count}</text></g>`,
  };
}

function toolGroups(theme, groups, y0) {
  const parts = [];
  let y = y0;
  let n = 0;
  groups.forEach((g, gi) => {
    if (gi > 0) {
      parts.push(`<line x1="${PAD}" y1="${y - 14}" x2="${W - PAD}" y2="${y - 14}" stroke="${theme.border}" stroke-opacity=".7"/>`);
    }
    parts.push(`<text class="g" x="${PAD}" y="${y + 24}">${esc(g.cat)}</text>`);
    let x = PAD + CAT_W;
    let lineY = y;
    for (const item of g.items) {
      const probe = chip(theme, item, 0, 0, 0);
      if (x + probe.w > W - PAD) {
        x = PAD + CAT_W;
        lineY += CHIP_H + 10;
      }
      const c = chip(theme, item, x, lineY, (0.5 + n * 0.012).toFixed(3));
      parts.push(c.markup);
      x += c.w + CHIP_GAP;
      n += 1;
    }
    y = lineY + CHIP_H + 28;
  });
  return { markup: parts.join(''), bottom: y - 28 };
}

export function stack(theme, d) {
  const t = stackTotals(d);
  const subtitle = 'Every language and tool in my repositories, private company work included.';
  const barY = 214;
  const gridY = barY + 62;
  const rows = Math.ceil(t.languages.length / LANG_COLS);
  const toolsLabelY = gridY + (rows - 1) * LANG_ROW + 72;
  const tools = toolGroups(theme, t.groups, toolsLabelY + 22);
  const footY = tools.bottom + 52;
  const H = footY + 40;
  const note = `Counted from the code and package files of ${t.repos} repositories  ·  updated ${longDate(d.updated)}`;
  return document({
    width: W,
    height: H,
    title: 'What I build with',
    desc: `${subtitle} Languages: ${t.languages.map((l) => `${l.name} ${pct(l.share)}`).join(', ')}. ` +
      t.groups.map((g) => `${g.cat}: ${g.items.map((i) => `${i.name} (${i.count})`).join(', ')}`).join('. ') + '.',
    css: [
      `text{font-family:${SANS}}.k,.p,.cn{font-family:${MONO}}`,
      `.t{font-size:40px;font-weight:800;letter-spacing:-1.4px;fill:${theme.text}}.s{font-size:16px;font-weight:500;fill:${theme.muted}}`,
      `.v{font-size:34px;font-weight:800;letter-spacing:-1.2px;fill:${theme.text}}.l{font-size:14px;font-weight:500;fill:${theme.text2}}`,
      `.k{font-size:13px;font-weight:500;fill:${theme.muted}}.f{font-size:14px;font-weight:500;fill:${theme.muted}}`,
      `.n{font-size:16px;font-weight:500;fill:${theme.text}}.p{font-size:13px;font-weight:500;fill:${theme.muted}}`,
      `.g{font-size:17px;font-weight:800;letter-spacing:-.3px;fill:${theme.text}}`,
      `.c{font-size:15px;font-weight:500;fill:${theme.text}}.cn{font-size:13px;font-weight:500;fill:${theme.muted}}`,
      `.grow{transform-origin:${PAD}px 0;animation:grow 1.1s cubic-bezier(.16,1,.3,1) .15s both}`,
      `@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}`,
      `.in{animation:in .5s ease both}@keyframes in{from{opacity:0}to{opacity:1}}`,
      `@media (prefers-reduced-motion: reduce){.grow,.in{animation:none}}`,
    ].join(''),
    body: [
      surface(theme, 'panel', { w: W, h: H }),
      `<text class="t" x="62" y="92">What I build with</text>`,
      `<text class="s" x="64" y="122">${esc(subtitle)}</text>`,
      ...header(t),
      `<text class="k" x="${PAD}" y="${barY - 18}">LANGUAGES · SHARE OF CODE</text>`,
      languageBar(theme, t.languages, barY),
      ...languageGrid(theme, t.languages, gridY),
      `<text class="k" x="${PAD}" y="${toolsLabelY}">TOOLS AND FRAMEWORKS · THE NUMBER IS HOW MANY REPOSITORIES USE IT</text>`,
      tools.markup,
      `<text class="f" x="${PAD}" y="${footY}" xml:space="preserve">${esc(note)}</text>`,
    ].join(''),
    fonts: ['inter-500', 'inter-800', 'mono-500'],
  });
}
