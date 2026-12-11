import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  RotateCcw,
  Sparkles,
  ArrowLeftRight,
  CheckCircle2,
  Loader2,
  Lightbulb,
  Shuffle,
} from 'lucide-react';
import { calculateSM2, formatIntervalHu } from '../utils/sm2';
import { generateMnemonicWithAI } from '../utils/gemini';

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function FlashcardMode({
  deck,
  onUpdateCard,
  apiKey,
  model,
  onOpenSettings,
}) {
  const [reverseMode, setReverseMode] = useState(false);
  const [studyAll, setStudyAll] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [sessionIndex, setSessionIndex] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);
  const [mnemonicLoading, setMnemonicLoading] = useState(false);
  const [mnemonicError, setMnemonicError] = useState('');

  // Build queue: due cards first, or all cards if studyAll is enabled
  const queue = useMemo(() => {
    const now = Date.now();
    const due = deck.cards.filter((c) => (c.sm2?.nextReview || 0) <= now);
    const base =
      studyAll || due.length === 0
        ? [...deck.cards]
        : [...due];

    if (shuffleSeed > 0) {
      return shuffleArray(base);
    }
    return base.sort((a, b) => (a.sm2?.nextReview || 0) - (b.sm2?.nextReview || 0));
  }, [deck.cards, studyAll, shuffleSeed]);

  const currentCard = queue[sessionIndex % Math.max(1, queue.length)];

  const handleRate = useCallback(
    (quality) => {
      if (!currentCard) return;
      const updatedSm2 = calculateSM2(currentCard.sm2, quality);
      onUpdateCard(deck.id, currentCard.id, { sm2: updatedSm2 });
      setFlipped(false);
      setMnemonicError('');
      setCompletedCount((c) => c + 1);
      setSessionIndex((idx) => (idx + 1 >= queue.length ? 0 : idx + 1));
    },
    [currentCard, deck.id, onUpdateCard, queue.length]
  );

  // Keyboard shortcuts: Space to flip, 1-4 to rate
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped) {
        if (e.key === '1') handleRate(1);
        if (e.key === '2') handleRate(3);
        if (e.key === '3') handleRate(4);
        if (e.key === '4') handleRate(5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flipped, handleRate]);

  const handleGenerateMnemonic = async (e) => {
    e.stopPropagation();
    if (!apiKey) {
      onOpenSettings();
      return;
    }
    setMnemonicLoading(true);
    setMnemonicError('');
    try {
      const text = await generateMnemonicWithAI(apiKey, model, currentCard);
      onUpdateCard(deck.id, currentCard.id, { mnemonic: text });
    } catch (err) {
      setMnemonicError(err.message);
    } finally {
      setMnemonicLoading(false);
    }
  };

  if (!currentCard) {
    return (
      <div className="empty-study">
        <CheckCircle2 size={42} className="text-success" />
        <h3>Mára minden esedékes kártyát átnéztél!</h3>
        <p>Az SM-2 algoritmus beütemezte a következő ismétléseket.</p>
        <button className="btn btn-primary" onClick={() => setStudyAll(true)}>
          Összes kártya gyakorlása mégis
        </button>
      </div>
    );
  }

  const now = Date.now();
  const dueRemaining = deck.cards.filter((c) => (c.sm2?.nextReview || 0) <= now).length;

  const previewIntervals = {
    1: formatIntervalHu(calculateSM2(currentCard.sm2, 1).interval),
    3: formatIntervalHu(calculateSM2(currentCard.sm2, 3).interval),
    4: formatIntervalHu(calculateSM2(currentCard.sm2, 4).interval),
    5: formatIntervalHu(calculateSM2(currentCard.sm2, 5).interval),
  };

  const frontLabel = reverseMode ? 'Definíció' : 'Fogalom';
  const frontText = reverseMode ? currentCard.definition : currentCard.term;
  const backLabel = reverseMode ? 'Fogalom' : 'Egyszerű definíció';
  const backText = reverseMode ? currentCard.term : currentCard.definition;

  return (
    <div className="study-container">
      <div className="study-toolbar">
        <div className="study-meta">
          <span className="pill">
            Esedékes: <strong>{dueRemaining}</strong>
          </span>
          <span className="pill">
            Ma átnézve: <strong>{completedCount}</strong>
          </span>
        </div>
        <div className="study-toggles">
          <button
            className={`btn btn-sm ${reverseMode ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              setReverseMode((r) => !r);
              setFlipped(false);
            }}
            title="Irány megfordítása"
          >
            <ArrowLeftRight size={14} />
            {reverseMode ? 'Definíció → Fogalom' : 'Fogalom → Definíció'}
          </button>
          <button
            className={`btn btn-sm ${shuffleSeed > 0 ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              setShuffleSeed((s) => s + 1);
              setSessionIndex(0);
              setFlipped(false);
            }}
            title="Kártyák véletlenszerű keverése"
          >
            <Shuffle size={14} />
            Keverés
          </button>
          <button
            className={`btn btn-sm ${studyAll ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              setStudyAll((s) => !s);
              setSessionIndex(0);
              setFlipped(false);
            }}
          >
            <RotateCcw size={14} />
            {studyAll ? 'Teljes pakli' : 'Csak esedékes'}
          </button>
        </div>
      </div>

      <div
        className={`flashcard ${flipped ? 'is-flipped' : ''}`}
        onClick={() => setFlipped((f) => !f)}
        role="button"
        tabIndex={0}
      >
        <div className="flashcard-top">
          <span className="card-side-badge">{flipped ? backLabel : frontLabel}</span>
          <span className="card-counter">
            {(sessionIndex % queue.length) + 1} / {queue.length}
          </span>
        </div>

        <div className="flashcard-body">
          {!flipped ? (
            <div className="flashcard-front-content">
              <h2 className={reverseMode ? 'card-def-large' : 'card-term-large'}>
                {frontText}
              </h2>
              <p className="flip-hint">Kattints vagy nyomj Space-t a megfordításhoz</p>
            </div>
          ) : (
            <div className="flashcard-back-content">
              <h3 className="card-back-term">{currentCard.term}</h3>
              <p className="card-back-def">{backText}</p>

              {currentCard.example && (
                <div className="card-example-box">
                  <span className="example-label">Példa</span>
                  <p>{currentCard.example}</p>
                </div>
              )}

              {currentCard.mnemonic ? (
                <div className="card-mnemonic-box">
                  <span className="mnemonic-label">
                    <Lightbulb size={14} /> Memóriatrükk (AI)
                  </span>
                  <p>{currentCard.mnemonic}</p>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm btn-ai-subtle"
                  onClick={handleGenerateMnemonic}
                  disabled={mnemonicLoading}
                >
                  {mnemonicLoading ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <Sparkles size={14} />
                  )}
                  {apiKey ? 'Memóriatrükk kérése (Gemini)' : 'AI memóriatrükk (API kulcs kell)'}
                </button>
              )}

              {mnemonicError && <p className="inline-error">{mnemonicError}</p>}
            </div>
          )}
        </div>
      </div>

      {flipped ? (
        <div className="sm2-rating-bar">
          <button className="rate-btn rate-again" onClick={() => handleRate(1)}>
            <span className="rate-key">1</span>
            <strong>Újra</strong>
            <small>{previewIntervals[1]}</small>
          </button>
          <button className="rate-btn rate-hard" onClick={() => handleRate(3)}>
            <span className="rate-key">2</span>
            <strong>Nehéz</strong>
            <small>{previewIntervals[3]}</small>
          </button>
          <button className="rate-btn rate-good" onClick={() => handleRate(4)}>
            <span className="rate-key">3</span>
            <strong>Jó</strong>
            <small>{previewIntervals[4]}</small>
          </button>
          <button className="rate-btn rate-easy" onClick={() => handleRate(5)}>
            <span className="rate-key">4</span>
            <strong>Könnyű</strong>
            <small>{previewIntervals[5]}</small>
          </button>
        </div>
      ) : (
        <div className="reveal-action-bar">
          <button className="btn btn-primary btn-lg" onClick={() => setFlipped(true)}>
            Válasz mutatása <kbd>Space</kbd>
          </button>
        </div>
      )}
    </div>
  );
}
