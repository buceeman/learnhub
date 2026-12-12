import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Send,
  Sparkles,
  CheckCircle2,
  XCircle,
  ArrowRight,
  ArrowLeftRight,
  Loader2,
  Cpu,
  Shuffle,
  Volume2,
  AlertTriangle,
  Lightbulb,
} from 'lucide-react';
import { calculateSM2, evaluateHungarianAnswerLocal } from '../utils/sm2';
import { evaluateAnswerWithAI } from '../utils/gemini';
import { speakHu, isSpeechSupported } from '../utils/speech';

function shuffleIds(ids) {
  const copy = [...ids];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isHardCard(card) {
  return (card.sm2?.lapses || 0) > 0 || (card.sm2?.efactor || 2.5) < 2.25;
}

function getHintPrefix(text, letterCount) {
  const trimmed = (text || '').trim();
  if (!trimmed || letterCount <= 0) return '';
  let seen = 0;
  for (let i = 0; i < trimmed.length; i++) {
    if (!/\s/.test(trimmed[i])) {
      seen++;
      if (seen === letterCount) {
        return trimmed.slice(0, i + 1);
      }
    }
  }
  return trimmed;
}

export default function ActiveRecallMode({
  deck,
  onUpdateCard,
  apiKey,
  model,
  useAiGrading = true,
  onToggleAiGrading,
  onOpenSettings,
}) {
  const [index, setIndex] = useState(0);
  const [reverseMode, setReverseMode] = useState(false);
  const [hardOnly, setHardOnly] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [answer, setAnswer] = useState('');
  const [hintState, setHintState] = useState({ cardKey: '', level: 0 });
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const aiActive = Boolean(apiKey) && useAiGrading;
  const hardCount = useMemo(() => deck.cards.filter(isHardCard).length, [deck.cards]);

  // Freeze queue order for the current deck session so updating SM-2 on submit
  // doesn't re-sort the array and jump to a different card while viewing feedback.
  const sessionCardIds = useMemo(() => {
    const base = hardOnly ? deck.cards.filter(isHardCard) : deck.cards;
    const ids = [...base]
      .sort((a, b) => (a.sm2?.nextReview || 0) - (b.sm2?.nextReview || 0))
      .map((c) => c.id);
    return shuffleSeed > 0 ? shuffleIds(ids) : ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck.id, shuffleSeed, hardOnly]);

  const currentCardId = sessionCardIds[index % Math.max(1, sessionCardIds.length)];
  const card = deck.cards.find((c) => c.id === currentCardId) || deck.cards[0];

  const evaluateLocally = useCallback(
    () =>
      reverseMode
        ? evaluateHungarianAnswerLocal(answer, card?.term || '', '')
        : evaluateHungarianAnswerLocal(answer, card?.definition || '', card?.term || ''),
    [answer, card, reverseMode]
  );

  const submitAnswer = useCallback(async () => {
    if (!card || !answer.trim() || loading || result) return;
    setLoading(true);
    setError('');

    try {
      let evaluation;
      if (aiActive) {
        evaluation = await evaluateAnswerWithAI(apiKey, model, {
          term: card.term,
          expectedDefinition: card.definition,
          userAnswer: answer,
          reverseMode,
        });
      } else {
        evaluation = evaluateLocally();
      }

      const normalizedEval = {
        ...evaluation,
        isCorrect: Boolean(evaluation.isCorrect) && Number(evaluation.score) >= 65,
      };
      setResult(normalizedEval);
      const quality = normalizedEval.score >= 85 ? 5 : normalizedEval.isCorrect ? 4 : 1;
      onUpdateCard(deck.id, card.id, { sm2: calculateSM2(card.sm2, quality) });
    } catch (err) {
      const fallback = evaluateLocally();
      setResult(fallback);
      const quality = fallback.score >= 85 ? 5 : fallback.isCorrect ? 4 : 1;
      onUpdateCard(deck.id, card.id, { sm2: calculateSM2(card.sm2, quality) });
      setError(`AI értékelés sikertelen (${err.message}), helyi kiértékelés használva.`);
    } finally {
      setLoading(false);
    }
  }, [aiActive, answer, apiKey, card, deck.id, evaluateLocally, loading, model, onUpdateCard, result, reverseMode]);

  const handleNext = useCallback(() => {
    setAnswer('');
    setResult(null);
    setError('');
    setIndex((i) => (i + 1 >= sessionCardIds.length ? 0 : i + 1));
  }, [sessionCardIds.length]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !result) {
        e.preventDefault();
        submitAnswer();
      } else if (e.key === 'Enter' && result && e.target.tagName !== 'BUTTON') {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNext, result, submitAnswer]);

  if (!card) return null;

  const cardKey = `${card.id}:${reverseMode}`;
  const hintLevel = hintState.cardKey === cardKey ? hintState.level : 0;
  const targetText = (reverseMode ? card.term : card.definition || '').trim();
  const maxHintLevel = Math.min(5, targetText.replace(/\s+/g, '').length);
  const hintText = getHintPrefix(targetText, hintLevel);

  const handleSubmit = (e) => {
    e.preventDefault();
    submitAnswer();
  };

  const handleToggleDirection = () => {
    setReverseMode((r) => !r);
    setAnswer('');
    setResult(null);
    setError('');
  };

  return (
    <div className="study-container">
      <div className="study-toolbar">
        <div className="study-meta">
          <span className="pill">
            Kérdés:{' '}
            <strong>
              {sessionCardIds.length > 0 ? (index % sessionCardIds.length) + 1 : 1} /{' '}
              {Math.max(1, sessionCardIds.length)}
            </strong>
          </span>
          <button
            type="button"
            className={`btn btn-sm ${aiActive ? 'pill-ai' : 'btn-secondary'}`}
            onClick={() => {
              if (!apiKey) {
                onOpenSettings?.();
              } else {
                onToggleAiGrading?.();
              }
            }}
            title={
              apiKey
                ? 'Kattints a Gemini AI értékelés ki/bekapcsolásához'
                : 'Add meg a Gemini API kulcsot a beállításokban'
            }
          >
            {aiActive ? (
              <>
                <Sparkles size={13} /> Gemini értékelés: BE
              </>
            ) : (
              <>
                <Cpu size={13} />{' '}
                {apiKey ? 'Gemini értékelés: KI (Helyi)' : 'Helyi értékelés (API kulcs nincs)'}
              </>
            )}
          </button>
        </div>

        <div className="study-toggles">
          <button
            type="button"
            className={`btn btn-sm ${shuffleSeed > 0 ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              setShuffleSeed((s) => s + 1);
              setIndex(0);
              setAnswer('');
              setResult(null);
              setError('');
            }}
            title="Fogalmak véletlenszerű keverése"
          >
            <Shuffle size={14} />
            Keverés
          </button>
          {hardCount > 0 && (
            <button
              type="button"
              className={`btn btn-sm ${hardOnly ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => {
                setHardOnly((h) => !h);
                setIndex(0);
                setAnswer('');
                setResult(null);
                setError('');
              }}
              title="Csak az elrontott / nehéz kártyák"
            >
              <AlertTriangle size={14} />
              Nehezek ({hardCount})
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ${reverseMode ? 'btn-primary' : 'btn-ghost'}`}
            onClick={handleToggleDirection}
            title="Irány megfordítása"
          >
            <ArrowLeftRight size={14} />
            {reverseMode ? 'Definíció → Fogalom' : 'Fogalom → Definíció'}
          </button>
        </div>
      </div>

      <div className="recall-card">
        <div className="flashcard-top">
          <span className="card-side-badge">
            {reverseMode
              ? 'Aktív felidézés — Nevezd meg a fogalmat'
              : 'Aktív felidézés — Írd le saját szavaiddal'}
          </span>
          {isSpeechSupported() && (
            <button
              type="button"
              className="icon-btn"
              title="Felolvasás magyarul"
              aria-label="Felolvasás magyarul"
              onClick={() => speakHu(reverseMode ? card.definition : card.term)}
            >
              <Volume2 size={16} />
            </button>
          )}
        </div>
        <h2 className={reverseMode ? 'quiz-prompt-example' : 'recall-term'}>
          {reverseMode ? card.definition : card.term}
        </h2>
        <p className="recall-instruction">
          {reverseMode
            ? 'Melyik fogalomhoz tartozik ez a definíció? Írd le a fogalom nevét!'
            : 'Mit jelent ez a fogalom? Fogalmazd meg röviden magyarul, emlékezetből!'}
        </p>

        <form onSubmit={handleSubmit} className="recall-form">
          <textarea
            className="recall-textarea"
            rows={reverseMode ? 2 : 4}
            placeholder={
              reverseMode
                ? 'Írd ide a fogalom nevét...'
                : 'Írd ide a definíciót saját szavaiddal...'
            }
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            disabled={!!result || loading}
          />

          {hintLevel > 0 && !result && (
            <div className="recall-hint" aria-live="polite">
              <Lightbulb size={15} />
              <span>
                Kezdőbetűk ({hintLevel}/{maxHintLevel}):{' '}
                <strong className="recall-hint-text">
                  {hintText}
                  {hintText.length < targetText.length ? '…' : ''}
                </strong>
              </span>
            </div>
          )}

          {!result && (
            <div className="recall-actions">
              {maxHintLevel > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary recall-hint-btn"
                  disabled={hintLevel >= maxHintLevel || loading}
                  onClick={() =>
                    setHintState((prev) => {
                      const current = prev.cardKey === cardKey ? prev.level : 0;
                      return { cardKey, level: Math.min(maxHintLevel, current + 1) };
                    })
                  }
                  title="Mutassa a válasz kezdőbetűit (1-5 betű)"
                >
                  <Lightbulb size={15} />
                  Segítség{hintLevel > 0 ? ` (${hintLevel}/${maxHintLevel})` : ''}
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setResult({
                    score: 0,
                    isCorrect: false,
                    feedback: reverseMode
                      ? 'Kihagyva — nézd meg a helyes fogalmat!'
                      : 'Kihagyva — nézd át a definíciót!',
                    missingKeyPoints: [],
                  });
                }}
              >
                Nem tudom, mutasd
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!answer.trim() || loading}
              >
                {loading ? <Loader2 size={16} className="spin" /> : <Send size={16} />}
                Kiértékelés
              </button>
            </div>
          )}
        </form>

        {error && <p className="inline-warning">{error}</p>}

        {result && (
          <div className={`recall-result ${result.isCorrect ? 'result-ok' : 'result-bad'}`}>
            <div className="result-header">
              <div className="result-status">
                {result.isCorrect ? (
                  <CheckCircle2 size={20} className="text-success" />
                ) : (
                  <XCircle size={20} className="text-danger" />
                )}
                <strong>{result.isCorrect ? 'Helyes felidézés!' : 'Még pontosítandó'}</strong>
              </div>
              <span className="score-badge">{result.score}%</span>
            </div>

            <p className="result-feedback">{result.feedback}</p>

            {result.missingKeyPoints && result.missingKeyPoints.length > 0 && (
              <div className="missing-points">
                <span>Hiányzó kulcselemek:</span>
                <div className="tag-list">
                  {result.missingKeyPoints.map((pt, i) => (
                    <span key={i} className="missing-tag">
                      {pt}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="expected-box">
              <span className="example-label">
                {reverseMode ? 'Elvárt fogalom' : 'Elvárt definíció'}
              </span>
              <p>
                {reverseMode ? <strong>{card.term}</strong> : card.definition}
              </p>
              {card.example && (
                <p className="expected-example">
                  <strong>Példa:</strong> {card.example}
                </p>
              )}
            </div>

            <div className="recall-next-row">
              <button className="btn btn-primary" onClick={handleNext}>
                Következő fogalom <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
