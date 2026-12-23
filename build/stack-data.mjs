// Collects languages, tools and stars across the owner's repositories for the "What I build
// with" panel and writes build/stack-data.json.
//
// Public repositories are read with any token (GH_TOKEN, the Actions token is enough).
// Private repositories are read only when PROFILE_TOKEN belongs to the owner; locally the gh
// login is used. Without that token the private totals already in stack-data.json are kept,
// so the panel never shrinks by accident. Only totals are stored: no private repository name
// leaves this script.
//
// Run: node build/stack-data.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOGIN, OWNER_TOKEN, PUBLIC_TOKEN, api, ownerAccess, pages } from './lib/github.mjs';
import { TECH } from './stack-catalog.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'stack-data.json');
// Showcase repos hold screenshots only, and the profile repo is this generator: neither says
// anything about the stacks used in real work.
const SKIP = (name) => /-showcase$/i.test(name) || name.toLowerCase() === LOGIN;
const IGNORED_DIRS = /(^|\/)(node_modules|vendor|bower_components|\.venv|venv|site-packages|dist|build|out|\.next|\.nuxt|coverage|third_party|target)\//;
const MANIFEST = /(^|\/)(package\.json|composer\.json|requirements[^/]*\.txt|pyproject\.toml|Pipfile|Cargo\.toml|go\.mod)$/;
const MAX_MANIFESTS = 40;

// ---------- manifest parsing: package names only, matched against the catalog ----------

const normPy = (name) => name.toLowerCase().replace(/_/g, '-');

function parseManifest(path, text) {
  const file = path.split('/').pop();
  const out = { npm: [], composer: [], pip: [], cargo: [], go: [] };
  try {
    if (file === 'package.json') {
      const pkg = JSON.parse(text);
      for (const key of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
        out.npm.push(...Object.keys(pkg[key] ?? {}));
      }
    } else if (file === 'composer.json') {
      const pkg = JSON.parse(text);
      out.composer.push(...Object.keys(pkg.require ?? {}), ...Object.keys(pkg['require-dev'] ?? {}));
    } else if (file.startsWith('requirements')) {
      for (const line of text.split(/\r?\n/)) {
        const name = line.replace(/#.*/, '').trim().match(/^([A-Za-z0-9_.-]+)/);
        if (name && !line.trim().startsWith('-')) out.pip.push(normPy(name[1]));
      }
    } else if (file === 'pyproject.toml' || file === 'Pipfile') {
      out.pip.push(...tomlDependencies(text, /^\[(tool\.poetry\.(group\.[^\]]+\.)?dependencies|packages|dev-packages)\]$/).map(normPy));
      for (const block of text.matchAll(/dependencies\s*=\s*\[([\s\S]*?)\]/g)) {
        for (const dep of block[1].matchAll(/["']([A-Za-z0-9_.-]+)/g)) out.pip.push(normPy(dep[1]));
      }
    } else if (file === 'Cargo.toml') {
      out.cargo.push(...tomlDependencies(text, /^\[((dev-|build-)?dependencies)\]$/));
      for (const m of text.matchAll(/^\[(?:dev-|build-)?dependencies\.([A-Za-z0-9_-]+)\]/gm)) out.cargo.push(m[1]);
    } else if (file === 'go.mod') {
      for (const m of text.matchAll(/^\s*(?:require\s+)?([a-z0-9.-]+\.[a-z]+\/[^\s]+)\s+v[0-9]/gm)) out.go.push(m[1]);
    }
  } catch {
    // A broken manifest says nothing reliable; skip it.
  }
  return out;
}

/** Keys of the TOML tables whose header matches `header`. */
function tomlDependencies(text, header) {
  const names = [];
  let inside = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('[')) {
      inside = header.test(line);
      continue;
    }
    const key = inside && line.match(/^([A-Za-z0-9_.-]+)\s*=/);
    if (key && key[1] !== 'python') names.push(key[1]);
  }
  return names;
}

function techsIn(paths, deps) {
  const found = new Set();
  for (const tech of TECH) {
    const hit =
      (tech.npm ?? []).some((n) => deps.npm.has(n)) ||
      (tech.npmPrefix ?? []).some((p) => [...deps.npm].some((n) => n.startsWith(p))) ||
      (tech.composer ?? []).some((n) => deps.composer.has(n)) ||
      (tech.pip ?? []).some((n) => deps.pip.has(normPy(n))) ||
      (tech.cargo ?? []).some((n) => deps.cargo.has(n)) ||
      (tech.go ?? []).some((n) => deps.go.has(n)) ||
      (tech.files ?? []).some((re) => paths.some((p) => re.test(p)));
    if (hit) found.add(tech.name);
  }
  return found;
}

// ---------- one repository ----------

async function scanRepo(repo, token) {
  const full = repo.full_name;
  const languages = await api(`repos/${full}/languages`, token).catch(() => ({}));
  let paths = [];
  let blobs = [];
  try {
    const tree = await api(`repos/${full}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`, token);
    const files = tree.tree.filter((t) => t.type === 'blob' && !IGNORED_DIRS.test(t.path));
    paths = files.map((t) => t.path);
    blobs = files.filter((t) => MANIFEST.test(t.path)).slice(0, MAX_MANIFESTS);
  } catch (error) {
    if (error.status !== 409) throw error; // 409 = empty repository
  }
  const deps = { npm: new Set(), composer: new Set(), pip: new Set(), cargo: new Set(), go: new Set() };
  for (const blob of blobs) {
    const text = await api(`repos/${full}/git/blobs/${blob.sha}`, token, true).catch(() => '');
    const parsed = parseManifest(blob.path, text);
    for (const [kind, names] of Object.entries(parsed)) names.forEach((n) => deps[kind].add(n));
  }
  return { languages, techs: techsIn(paths, deps) };
}

function emptyTotals() {
  return { repos: 0, bytes: {}, langRepos: {}, tech: {} };
}

async function scanAll(repos, token) {
  const totals = emptyTotals();
  for (const repo of repos) {
    const { languages, techs } = await scanRepo(repo, token);
    totals.repos += 1;
    for (const [lang, bytes] of Object.entries(languages)) {
      totals.bytes[lang] = (totals.bytes[lang] ?? 0) + bytes;
      totals.langRepos[lang] = (totals.langRepos[lang] ?? 0) + 1;
    }
    for (const name of techs) totals.tech[name] = (totals.tech[name] ?? 0) + 1;
  }
  return totals;
}

// ---------- main ----------

const previous = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
const owned = (r) => r.owner.login.toLowerCase() === LOGIN && !r.fork && !r.archived && !SKIP(r.name);

// Dates follow the owner's clock (WIB), not UTC.
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const publicAll = await pages(`users/${LOGIN}/repos?type=owner`, PUBLIC_TOKEN);
const publicRepos = publicAll.filter(owned);
const publicTotals = await scanAll(publicRepos, PUBLIC_TOKEN);

const full = await ownerAccess();
let privateTotals = previous?.private ?? emptyTotals();
let privateUpdated = previous?.privateUpdated ?? null;
if (full) {
  const privateRepos = (await pages('user/repos?affiliation=owner&visibility=private', OWNER_TOKEN)).filter(owned);
  privateTotals = await scanAll(privateRepos, OWNER_TOKEN);
  privateUpdated = today();
}

const stars = Object.fromEntries(
  publicAll
    .filter((r) => r.stargazers_count > 0)
    .map((r) => [r.name, r.stargazers_count]),
);

const data = {
  updated: today(),
  privateUpdated,
  public: publicTotals,
  private: privateTotals,
  stars,
};
writeFileSync(OUT, `${JSON.stringify(data, null, 2)}\n`);
console.log(JSON.stringify({
  owner: full,
  publicRepos: publicTotals.repos,
  privateRepos: privateTotals.repos,
  languages: Object.keys({ ...publicTotals.bytes, ...privateTotals.bytes }).length,
  techs: Object.keys({ ...publicTotals.tech, ...privateTotals.tech }).length,
  stars,
}));
