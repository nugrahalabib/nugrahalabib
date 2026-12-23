// Generates every profile SVG in a dark and a light variant into ../assets.
// Run: FONT_PYTHON=<python with fonttools+brotli> node build.mjs [name-filter ...]
// FONT_FULL=1 embeds the prebuilt fonts instead (no Python needed, used by the profile workflow).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { THEMES } from './lib/svg.mjs';
import { hero } from './components/hero.mjs';
import { activity } from './components/activity.mjs';
import { heatmap } from './components/heatmap.mjs';
import { moreToggle } from './components/more.mjs';
import { stack } from './components/stack.mjs';
import { card } from './components/card.mjs';
import { about } from './components/about.mjs';
import { partners } from './components/partners.mjs';
import { journey } from './components/journey.mjs';
import { contact, linkButton, principles, sectionTitle } from './components/blocks.mjs';
import { ABOUT, CARDS, CONTACT, HERO, JOURNEY, LINKS, MORE_CARDS, PARTNERS, PRINCIPLES, SECTIONS } from './content.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'assets');
mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
const data = (file) => JSON.parse(readFileSync(join(HERE, file), 'utf8'));
const ACTIVITY = data('activity-data.json');
const STACK = data('stack-data.json');

// A card can name a public repo in `stars`: its status pill then shows the live star count.
const withStars = (item) => (item.stars && STACK.stars[item.stars]
  ? { ...item, status: { ...item.status, label: `${STACK.stars[item.stars]} stars` } }
  : item);

const jobs = [
  { name: 'header', render: (t) => hero(t, HERO) },
  ...LINKS.map((l) => ({ name: `link-${l.id}`, render: (t) => linkButton(t, l) })),
  { name: 'heatmap', render: (t) => heatmap(t, ACTIVITY) },
  { name: 'about', render: (t) => about(t, ABOUT) },
  { name: 'partners', render: (t) => partners(t, PARTNERS) },
  { name: 'section-work', render: (t) => sectionTitle(t, SECTIONS.work) },
  ...CARDS.map((item) => ({ name: `card-${item.id}`, render: (t) => card(t, withStars(item)) })),
  { name: 'more-toggle', render: (t) => moreToggle(t, MORE_CARDS) },
  ...MORE_CARDS.map((item) => ({ name: `card-${item.id}`, render: (t) => card(t, withStars(item)) })),
  { name: 'stack', render: (t) => stack(t, STACK) },
  { name: 'activity', render: (t) => activity(t, ACTIVITY) },
  { name: 'principles', render: (t) => principles(t, PRINCIPLES) },
  { name: 'journey', render: (t) => journey(t, JOURNEY) },
  { name: 'contact', render: (t) => contact(t, CONTACT) },
];

for (const job of jobs.filter((j) => !only.length || only.some((o) => j.name.includes(o)))) {
  let size = 0;
  for (const theme of Object.values(THEMES)) {
    const svg = job.render(theme);
    size = svg.length;
    writeFileSync(join(OUT, `${job.name}-${theme.name}.svg`), svg, 'utf8');
  }
  console.log(`${job.name.padEnd(28)} ${(size / 1024).toFixed(1)} KB`);
}
