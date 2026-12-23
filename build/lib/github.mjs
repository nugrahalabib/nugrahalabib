// GitHub API access for the data scripts, the same locally and in the profile workflow.
//
// GH_TOKEN reads public data (the Actions token is enough). PROFILE_TOKEN, a read-only token of
// the owner, also unlocks private repositories and pull requests. Locally both fall back to the
// gh login, which is the owner.
import { execFileSync } from 'node:child_process';

export const LOGIN = 'nugrahalabib';

const localToken = () => {
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
};

export const PUBLIC_TOKEN = process.env.GH_TOKEN || localToken();
export const OWNER_TOKEN = process.env.PROFILE_TOKEN || (process.env.CI ? '' : localToken());
if (!PUBLIC_TOKEN) throw new Error('No GitHub token: set GH_TOKEN or log in with gh');

export async function api(path, token = PUBLIC_TOKEN, raw = false) {
  const res = await fetch(`https://api.github.com/${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'profile-readme-updater',
    },
  });
  if (!res.ok) {
    const error = new Error(`GitHub API ${res.status} on ${path.split('?')[0]}`);
    error.status = res.status;
    throw error;
  }
  return raw ? res.text() : res.json();
}

export async function graphql(query, token = PUBLIC_TOKEN) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-readme-updater' },
    body: JSON.stringify({ query }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(`GitHub GraphQL failed: ${res.status} ${JSON.stringify(body.errors ?? body.message)}`);
  return body.data;
}

export async function pages(path, token = PUBLIC_TOKEN) {
  const all = [];
  for (let page = 1; page < 20; page += 1) {
    const batch = await api(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`, token);
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

/** True when OWNER_TOKEN belongs to the owner, so private data can be read. */
export async function ownerAccess() {
  if (!OWNER_TOKEN) return false;
  try {
    return (await api('user', OWNER_TOKEN)).login === LOGIN;
  } catch {
    return false;
  }
}
