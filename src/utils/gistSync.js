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

function pickNewerSm2(localSm2, remoteSm2) {
  if (!localSm2) return remoteSm2;
  if (!remoteSm2) return localSm2;
  const localTime = localSm2.lastReviewed || 0;
  const remoteTime = remoteSm2.lastReviewed || 0;
  if (remoteTime !== localTime) {
    return remoteTime > localTime ? remoteSm2 : localSm2;
  }
  return (remoteSm2.totalReviews || 0) >= (localSm2.totalReviews || 0) ? remoteSm2 : localSm2;
}

function mergeCards(localCards = [], remoteCards = []) {
  const norm = (s) => String(s || '').trim().toLowerCase();
  const merged = [];
  const matchedLocalIndices = new Set();

  for (const rCard of remoteCards) {
    let localIdx = localCards.findIndex(
      (l, idx) => !matchedLocalIndices.has(idx) && l.id && rCard.id && l.id === rCard.id
    );
    if (localIdx === -1) {
      const rKey = norm(rCard.term);
      localIdx = localCards.findIndex(
        (l, idx) => !matchedLocalIndices.has(idx) && norm(l.term) === rKey
      );
    }

    if (localIdx !== -1) {
      matchedLocalIndices.add(localIdx);
      const lCard = localCards[localIdx];
      merged.push({
        ...lCard,
        ...rCard,
        example: rCard.example || lCard.example || '',
        sm2: pickNewerSm2(lCard.sm2, rCard.sm2),
      });
    } else {
      merged.push(rCard);
    }
  }

  localCards.forEach((lCard, idx) => {
    if (!matchedLocalIndices.has(idx)) {
      merged.push(lCard);
    }
  });

  return merged;
}

/**
 * Smartly merges local and remote (Gist) decks:
 * - Preserves local-only and remote-only decks
 * - Matches decks by id or normalized title and merges their cards
 * - For matching cards, keeps whichever SM-2 progress was reviewed more recently
 */
export function mergeDecks(localDecks = [], remoteDecks = []) {
  const norm = (s) => String(s || '').trim().toLowerCase();
  const merged = [];
  const matchedLocalIndices = new Set();

  for (const rDeck of remoteDecks) {
    let localIdx = localDecks.findIndex(
      (l, idx) => !matchedLocalIndices.has(idx) && l.id && rDeck.id && l.id === rDeck.id
    );
    if (localIdx === -1) {
      const rTitle = norm(rDeck.title);
      localIdx = localDecks.findIndex(
        (l, idx) => !matchedLocalIndices.has(idx) && norm(l.title) === rTitle
      );
    }

    if (localIdx !== -1) {
      matchedLocalIndices.add(localIdx);
      const lDeck = localDecks[localIdx];
      merged.push({
        ...lDeck,
        ...rDeck,
        examDate: rDeck.examDate || lDeck.examDate || '',
        cards: mergeCards(lDeck.cards, rDeck.cards),
      });
    } else {
      merged.push(rDeck);
    }
  }

  localDecks.forEach((lDeck, idx) => {
    if (!matchedLocalIndices.has(idx)) {
      merged.push(lDeck);
    }
  });

  return merged;
}

/**
 * Merges daily study stats for the current day, keeping the highest review count and streak.
 */
export function mergeDailyStats(localStats, remoteStats, todayStr) {
  if (!remoteStats || remoteStats.date !== todayStr) {
    return localStats;
  }
  if (!localStats || localStats.date !== todayStr) {
    return remoteStats;
  }
  return {
    date: todayStr,
    reviewed: Math.max(localStats.reviewed || 0, remoteStats.reviewed || 0),
    streak: Math.max(localStats.streak || 0, remoteStats.streak || 0),
    lastStudyDate: remoteStats.lastStudyDate || localStats.lastStudyDate || null,
  };
}
