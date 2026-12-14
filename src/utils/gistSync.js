const GIST_FILENAME = 'learnhub-data.json';
const GIST_DESCRIPTION = 'LearnHub tanulókártyák és haladás szinkronizálása';

function githubHeaders(token) {
  const clean = String(token || '').trim();
  if (!clean) {
    throw new Error('Nincs megadva GitHub Personal Access Token.');
  }
  return {
    Authorization: `Bearer ${clean}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function parseGithubError(res) {
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    return 'Érvénytelen vagy lejárt GitHub token.';
  }
  if (res.status === 403) {
    return data?.message || 'Nincs jogosultság (ellenőrizd a "gist" jogosultságot a tokenen).';
  }
  if (res.status === 404) {
    return 'A megadott Gist nem található, vagy nincs hozzáférésed hozzá.';
  }
  return data?.message || `GitHub API hiba (HTTP ${res.status}).`;
}

/**
 * Verifies a GitHub token and checks whether it has the `gist` scope (for classic PATs).
 */
export async function testGithubToken(token) {
  const res = await fetch('https://api.github.com/user', {
    headers: githubHeaders(token),
  });
  if (!res.ok) {
    throw new Error(await parseGithubError(res));
  }
  const user = await res.json();
  const scopes = res.headers.get('x-oauth-scopes') || '';
  const hasGistScope =
    scopes === '' || // Fine-grained PATs don't send x-oauth-scopes
    scopes
      .split(',')
      .map((s) => s.trim())
      .includes('gist');

  if (!hasGistScope) {
    throw new Error(
      `Sikeres bejelentkezés (@${user.login}), de a tokenből hiányzik a "gist" jogosultság.`
    );
  }

  return {
    login: user.login,
    avatarUrl: user.avatar_url,
  };
}

/**
 * Searches the user's gists for an existing LearnHub sync gist.
 */
export async function findLearnHubGist(token) {
  const res = await fetch('https://api.github.com/gists?per_page=100', {
    headers: githubHeaders(token),
  });
  if (!res.ok) {
    throw new Error(await parseGithubError(res));
  }
  const gists = await res.json();
  const match = gists.find((g) => g.files && Object.hasOwn(g.files, GIST_FILENAME));
  return match ? match.id : null;
}

/**
 * Uploads decks & daily stats to a private GitHub Gist.
 * Creates the gist if none exists yet, or updates the existing one.
 */
export async function pushToGist({ token, gistId, payload }) {
  const headers = githubHeaders(token);
  let targetId = String(gistId || '').trim();

  if (!targetId) {
    targetId = (await findLearnHubGist(token)) || '';
  }

  const body = JSON.stringify({
    description: GIST_DESCRIPTION,
    public: false,
    files: {
      [GIST_FILENAME]: {
        content: JSON.stringify(payload, null, 2),
      },
    },
  });

  const url = targetId
    ? `https://api.github.com/gists/${encodeURIComponent(targetId)}`
    : 'https://api.github.com/gists';
  const method = targetId ? 'PATCH' : 'POST';

  const res = await fetch(url, { method, headers, body });
  if (!res.ok) {
    throw new Error(await parseGithubError(res));
  }

  const saved = await res.json();
  return {
    gistId: saved.id,
    updatedAt: saved.updated_at || new Date().toISOString(),
  };
}

/**
 * Downloads decks & daily stats from a GitHub Gist.
 * If gistId is omitted, automatically searches for the user's LearnHub gist.
 */
export async function pullFromGist({ token, gistId }) {
  const headers = githubHeaders(token);
  let targetId = String(gistId || '').trim();

  if (!targetId) {
    targetId = (await findLearnHubGist(token)) || '';
  }

  if (!targetId) {
    throw new Error(
      'Nem található mentett LearnHub Gist ezen a fiókon. Előbb tölts fel adatokat egy eszközről.'
    );
  }

  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(targetId)}`, {
    headers,
  });
  if (!res.ok) {
    throw new Error(await parseGithubError(res));
  }

  const gist = await res.json();
  const file = gist.files?.[GIST_FILENAME];
  if (!file) {
    throw new Error(`A Gist nem tartalmazza a "${GIST_FILENAME}" fájlt.`);
  }

  let rawContent = file.content;
  if (file.truncated && file.raw_url) {
    const rawRes = await fetch(file.raw_url, { headers });
    if (!rawRes.ok) {
      throw new Error('Nem sikerült letölteni a teljes Gist tartalmat.');
    }
    rawContent = await rawRes.text();
  }

  const data = JSON.parse(rawContent);
  if (!Array.isArray(data?.decks)) {
    throw new Error('A felhőben lévő LearnHub adat formátuma érvénytelen.');
  }

  return {
    gistId: gist.id,
    data,
    updatedAt: gist.updated_at || new Date().toISOString(),
  };
}
