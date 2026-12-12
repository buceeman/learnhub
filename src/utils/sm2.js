/**
 * SM-2 Spaced Repetition Algorithm implementation.
 * Quality ratings:
 *   1 = Újra (Again / Forgot)
 *   3 = Nehéz (Hard)
 *   4 = Jó (Good)
 *   5 = Könnyű (Easy)
 */
export function calculateSM2(sm2, quality) {
  const prev = sm2 || {
    interval: 0,
    repetition: 0,
    efactor: 2.5,
    nextReview: Date.now(),
    lapses: 0,
    totalReviews: 0,
  };

  let { interval, repetition, efactor, lapses, totalReviews } = prev;

  if (quality < 3) {
    repetition = 0;
    interval = 0; // Review again in current session / today
    lapses = (lapses || 0) + 1;
  } else {
    if (repetition === 0) {
      interval = quality === 5 ? 3 : 1;
    } else if (repetition === 1) {
      interval = quality === 5 ? 7 : 6;
    } else {
      const multiplier = quality === 3 ? 0.8 : quality === 5 ? 1.3 : 1.0;
      interval = Math.max(1, Math.round(interval * efactor * multiplier));
    }
    repetition += 1;
  }

  efactor = efactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  if (efactor < 1.3) efactor = 1.3;

  const nextReview =
    interval === 0
      ? Date.now() + 1000 * 60 * 2 // 2 minutes for "Újra"
      : Date.now() + interval * 24 * 60 * 60 * 1000;

  return {
    interval,
    repetition,
    efactor: Number(efactor.toFixed(2)),
    nextReview,
    lapses: lapses || 0,
    totalReviews: (totalReviews || 0) + 1,
    lastReviewed: Date.now(),
  };
}

/**
 * Formats an interval in days into natural Hungarian.
 */
export function formatIntervalHu(days) {
  if (days <= 0) return '2 perc múlva';
  if (days === 1) return '1 nap';
  if (days < 7) return `${days} nap`;
  if (days < 30) {
    const weeks = Math.round(days / 7);
    return `${weeks} hét`;
  }
  const months = Math.round(days / 30);
  return `${months} hónap`;
}

/**
 * Computes deck-level learning statistics.
 */
export function getDeckStats(cards) {
  const now = Date.now();
  let dueCount = 0;
  let newCount = 0;
  let learningCount = 0;
  let masteredCount = 0;

  for (const c of cards) {
    const sm2 = c.sm2 || {};
    if (!sm2.totalReviews) {
      newCount++;
      dueCount++;
    } else {
      if ((sm2.nextReview || 0) <= now) {
        dueCount++;
      }
      if ((sm2.interval || 0) >= 6 && (sm2.repetition || 0) >= 2) {
        masteredCount++;
      } else {
        learningCount++;
      }
    }
  }

  const total = cards.length || 1;
  const masteryPercent = Math.round((masteredCount / total) * 100);

  return {
    total: cards.length,
    dueCount,
    newCount,
    learningCount,
    masteredCount,
    masteryPercent,
  };
}

/**
 * Normalizes Hungarian text for local fuzzy comparison.
 */
function normalizeHu(text, stripAccents = false) {
  let s = String(text || '')
    .toLowerCase()
    .replace(/[.,;:!?()"'„”–—-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripAccents) {
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  return s;
}

const HU_STOPWORDS = new Set([
  'a', 'az', 'es', 'is', 'hogy', 'egy', 'vagy', 'mert', 'mint', 'nem',
  'van', 'ami', 'aki', 'amely', 'ha', 'de', 'meg', 'el', 'be', 'ki',
  'fel', 'le', 'azt', 'ezt', 'olyan', 'amikor', 'ahol', 'akkor', 'altal',
  'szerint', 'miatt', 'kozott', 'soran', 'reszere', 'szamara', 'minden',
  'peldaul', 'stb', 'tehat', 'viszont', 'igen', 'nagyon', 'csak', 'mar',
]);

const HU_NEGATIONS = new Set(['nem', 'nincs', 'nincsen', 'soha', 'sem', 'tilos', 'nelkul']);

function wordsMatchHu(ew, uw) {
  if (uw === ew) return true;
  if (uw.length < 4 || ew.length < 4) return false;
  const stemE = ew.slice(0, Math.max(4, Math.floor(ew.length * 0.72)));
  const stemU = uw.slice(0, Math.max(4, Math.floor(uw.length * 0.72)));
  return uw.startsWith(stemE) || ew.startsWith(stemU);
}

/**
 * Local fallback answer evaluator when Gemini API is not configured.
 * Uses Hungarian keyword overlap, negation check, and precision+recall scoring.
 */
export function evaluateHungarianAnswerLocal(userAnswer, expectedAnswer, term = '') {
  const uNorm = normalizeHu(userAnswer, false);
  const eNorm = normalizeHu(expectedAnswer, false);

  if (!uNorm) {
    return {
      score: 0,
      isCorrect: false,
      feedback: 'Nem írtál választ. Próbáld meg saját szavaiddal megfogalmazni!',
      missingKeyPoints: [],
    };
  }

  if (uNorm === eNorm) {
    return {
      score: 100,
      isCorrect: true,
      feedback: 'Tökéletes, pontos válasz!',
      missingKeyPoints: [],
    };
  }

  const uNoAcc = normalizeHu(userAnswer, true);
  const eNoAcc = normalizeHu(expectedAnswer, true);
  if (uNoAcc === eNoAcc) {
    return {
      score: 95,
      isCorrect: true,
      feedback: 'Helyes válasz! (Apró ékezeti eltéréssel.)',
      missingKeyPoints: [],
    };
  }

  const extractKeywords = (str) =>
    normalizeHu(str, true)
      .split(' ')
      .filter((w) => w.length >= 3 && !HU_STOPWORDS.has(w));

  const termWords = new Set(extractKeywords(term));
  let expectedWords = [...new Set(extractKeywords(expectedAnswer))];
  const filteredExpected = expectedWords.filter((w) => !termWords.has(w));
  if (filteredExpected.length >= 2) {
    expectedWords = filteredExpected;
  }

  const userWords = [...new Set(extractKeywords(userAnswer))];

  if (userWords.length === 0) {
    return {
      score: 10,
      isCorrect: false,
      feedback: 'A válasz túl rövid vagy nem tartalmaz érdemi kulcsszavakat.',
      missingKeyPoints: expectedWords.slice(0, 4),
    };
  }

  if (expectedWords.length === 0) {
    const match = uNoAcc === eNoAcc || (uNoAcc.length >= 4 && eNoAcc.includes(uNoAcc) && uNoAcc.length >= eNoAcc.length * 0.6);
    return {
      score: match ? 85 : 20,
      isCorrect: match,
      feedback: match ? 'Helyes irány!' : 'Próbáld pontosítani a választ.',
      missingKeyPoints: [],
    };
  }

  let matchedExpected = 0;
  const missing = [];
  for (const ew of expectedWords) {
    if (userWords.some((uw) => wordsMatchHu(ew, uw))) {
      matchedExpected++;
    } else {
      missing.push(ew);
    }
  }

  let matchedUser = 0;
  for (const uw of userWords) {
    if (expectedWords.some((ew) => wordsMatchHu(ew, uw))) {
      matchedUser++;
    }
  }

  const userTokensAll = normalizeHu(userAnswer, true).split(' ').filter(Boolean);
  const expectedTokensAll = normalizeHu(expectedAnswer, true).split(' ').filter(Boolean);
  const userHasNegation = userTokensAll.some((w) => HU_NEGATIONS.has(w));
  const expectedHasNegation = expectedTokensAll.some((w) => HU_NEGATIONS.has(w));
  const negationMismatch = userHasNegation !== expectedHasNegation;

  const recall = matchedExpected / expectedWords.length;
  const precision = matchedUser / userWords.length;
  let score = Math.min(100, Math.round((0.65 * recall + 0.35 * precision) * 100));

  const minMatchesRequired = Math.min(2, expectedWords.length);
  let isCorrect = score >= 65 && matchedExpected >= minMatchesRequired;

  let feedback = '';
  if (negationMismatch) {
    score = Math.min(score, 40);
    isCorrect = false;
    feedback = 'Figyelj a tagadásra! A válaszod ellentétes értelmű az elvárt definícióval.';
  } else if (score >= 80 && isCorrect) {
    feedback = 'Nagyon jó! A lényegi kulcselemeket pontosan felidézted.';
  } else if (isCorrect) {
    feedback = 'Elfogadható válasz! A fő gondolat megvan, de néhány részlet még pontosítható.';
  } else {
    feedback = 'Ez a válasz most nem találta el a fogalom lényegét — nézd át a pontos definíciót alább.';
  }

  return {
    score,
    isCorrect,
    feedback,
    missingKeyPoints: missing.slice(0, 4),
  };
}
