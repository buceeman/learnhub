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
  'a', 'az', 'és', 'is', 'hogy', 'egy', 'vagy', 'mert', 'mint', 'nem',
  'van', 'ami', 'aki', 'amely', 'ha', 'de', 'meg', 'el', 'be', 'ki',
  'fel', 'le', 'azt', 'ezt', 'olyan', 'amikor', 'ahol', 'akkor', 'által',
  'szerint', 'miatt', 'között', 'során', 'részére', 'számára', 'minden',
]);

/**
 * Local fallback answer evaluator when Gemini API is not configured.
 * Uses Hungarian keyword overlap + accent-aware similarity.
 */
export function evaluateHungarianAnswerLocal(userAnswer, expectedAnswer) {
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
      .filter((w) => w.length > 2 && !HU_STOPWORDS.has(w));

  const expectedWords = [...new Set(extractKeywords(expectedAnswer))];
  const userWords = new Set(extractKeywords(userAnswer));

  if (expectedWords.length === 0) {
    const match = uNoAcc.includes(eNoAcc) || eNoAcc.includes(uNoAcc);
    return {
      score: match ? 85 : 20,
      isCorrect: match,
      feedback: match ? 'Helyes irány!' : 'Próbáld pontosítani a választ.',
      missingKeyPoints: [],
    };
  }

  let matched = 0;
  const missing = [];

  for (const ew of expectedWords) {
    // Prefix/stem match for Hungarian agglutination (e.g., adó / adózás / adót)
    const stem = ew.slice(0, Math.max(4, Math.floor(ew.length * 0.72)));
    const found = [...userWords].some(
      (uw) => uw === ew || uw.startsWith(stem) || ew.startsWith(uw.slice(0, Math.max(4, Math.floor(uw.length * 0.72))))
    );
    if (found) {
      matched++;
    } else {
      missing.push(ew);
    }
  }

  const score = Math.min(100, Math.round((matched / expectedWords.length) * 100));
  const isCorrect = score >= 55;

  let feedback = '';
  if (score >= 80) {
    feedback = 'Nagyon jó! A lényegi kulcselemeket pontosan felidézted.';
  } else if (score >= 55) {
    feedback = 'Részben jó! A fő gondolat megvan, de néhány részlet még pontosítható.';
  } else {
    feedback = 'Még gyakorolni érdemes ezt a fogalmat — nézd meg a pontos definíciót alább.';
  }

  return {
    score,
    isCorrect,
    feedback,
    missingKeyPoints: missing.slice(0, 4),
  };
}
