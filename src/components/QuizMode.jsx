import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { CheckCircle2, XCircle, ArrowRight, RotateCcw, Trophy, Shuffle } from 'lucide-react';
import { calculateSM2 } from '../utils/sm2';

function buildQuizQuestions(cards, quizType, count = 10) {
  const eligible =
    quizType === 'example'
      ? cards.filter((c) => c.example && c.example.trim().length > 0)
      : cards;

  if (eligible.length < 2) return [];

  const shuffled = [...eligible].sort(() => Math.random() - 0.5).slice(0, count);

  return shuffled.map((target) => {
    const distractors = cards
      .filter((c) => c.id !== target.id)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);

    const options = [target, ...distractors]
      .sort(() => Math.random() - 0.5)
      .map((c) => ({
        id: c.id,
        label: quizType === 'example' ? c.term : c.definition,
      }));

    return {
      card: target,
      prompt: quizType === 'example' ? target.example : target.term,
      promptLabel:
        quizType === 'example'
          ? 'Melyik fogalomhoz tartozik ez a példa?'
          : 'Melyik definíció tartozik ehhez a fogalomhoz?',
      correctId: target.id,
      options,
    };
  });
}

export default function QuizMode({ deck, onUpdateCard }) {
  const hasExamples = useMemo(
    () => deck.cards.filter((c) => c.example && c.example.trim()).length >= 4,
    [deck.cards]
  );

  const [quizType, setQuizType] = useState('definition'); // 'definition' | 'example'
  const [questionCount, setQuestionCount] = useState('10'); // '5' | '10' | '20' | '50' | 'all'
  const [roundKey, setRoundKey] = useState(0);
  const [qIndex, setQIndex] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  const eligibleCount = useMemo(
    () =>
      quizType === 'example'
        ? deck.cards.filter((c) => c.example && c.example.trim().length > 0).length
        : deck.cards.length,
    [deck.cards, quizType]
  );

  const resolvedCount =
    questionCount === 'all'
      ? eligibleCount
      : Math.min(Number(questionCount), eligibleCount);

  const questions = useMemo(
    () => buildQuizQuestions(deck.cards, quizType, resolvedCount),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deck.id, quizType, resolvedCount, roundKey]
  );

  const restart = (newType = quizType, newCount = questionCount) => {
    setQuizType(newType);
    setQuestionCount(newCount);
    setRoundKey((k) => k + 1);
    setQIndex(0);
    setSelectedId(null);
    setScore(0);
    setFinished(false);
  };

  const currentQ = questions[qIndex];

  const handleSelect = useCallback(
    (optId) => {
      if (selectedId !== null || !currentQ) return;
      setSelectedId(optId);
      const isCorrect = optId === currentQ.correctId;
      if (isCorrect) setScore((s) => s + 1);
      onUpdateCard(deck.id, currentQ.card.id, {
        sm2: calculateSM2(currentQ.card.sm2, isCorrect ? 4 : 1),
      });
    },
    [currentQ, deck.id, onUpdateCard, selectedId]
  );

  const handleNext = useCallback(() => {
    if (qIndex + 1 >= questions.length) {
      setFinished(true);
    } else {
      setQIndex((i) => i + 1);
      setSelectedId(null);
    }
  }, [qIndex, questions.length]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (finished || !currentQ) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      if (selectedId === null) {
        const idx = ['1', '2', '3', '4'].indexOf(e.key);
        if (idx !== -1 && currentQ.options[idx]) {
          handleSelect(currentQ.options[idx].id);
        }
      } else if (e.key === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentQ, finished, handleNext, handleSelect, selectedId]);

  if (deck.cards.length < 4) {
    return (
      <div className="empty-study">
        <h3>Legalább 4 kártya szükséges a feleletválasztós kvízhez.</h3>
      </div>
    );
  }

  if (finished) {
    const pct = Math.round((score / questions.length) * 100);
    return (
      <div className="empty-study">
        <Trophy size={44} className="text-accent" />
        <h3>Kvíz befejezve!</h3>
        <p className="quiz-final-score">
          Eredmény: <strong>{score} / {questions.length}</strong> ({pct}%)
        </p>
        <button className="btn btn-primary" onClick={() => restart()}>
          <RotateCcw size={16} /> Új {questions.length} kérdéses kör
        </button>
      </div>
    );
  }

  if (!currentQ) return null;

  const countPresets = [5, 10, 20, 50].filter((n) => n < eligibleCount);
  const effectiveCount = countPresets.includes(Number(questionCount)) ? questionCount : 'all';

  return (
    <div className="study-container">
      <div className="study-toolbar">
        <div className="study-meta">
          <span className="pill">
            Kérdés: <strong>{qIndex + 1} / {questions.length}</strong>
          </span>
          <span className="pill">
            Pontszám: <strong>{score}</strong>
          </span>
        </div>

        <div className="study-toggles">
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => restart(quizType, questionCount)}
            title="Kérdések újrakeverése"
          >
            <Shuffle size={14} />
            Keverés
          </button>
          <select
            aria-label="Kérdések száma"
            className="text-input quiz-count-select"
            value={effectiveCount}
            onChange={(e) => restart(quizType, e.target.value)}
          >
            {countPresets.map((n) => (
              <option key={n} value={String(n)}>
                {n} kérdés
              </option>
            ))}
            <option value="all">Összes ({eligibleCount})</option>
          </select>

          {hasExamples && (
            <>
              <button
                className={`btn btn-sm ${quizType === 'definition' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => restart('definition')}
              >
                Definíció kvíz
              </button>
              <button
                className={`btn btn-sm ${quizType === 'example' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => restart('example')}
              >
                Példa-felismerő
              </button>
            </>
          )}
        </div>
      </div>

      <div className="quiz-card">
        <span className="card-side-badge">{currentQ.promptLabel}</span>
        <h2 className={quizType === 'example' ? 'quiz-prompt-example' : 'quiz-prompt-term'}>
          {currentQ.prompt}
        </h2>

        <div className="quiz-options">
          {currentQ.options.map((opt, idx) => {
            let stateClass = '';
            if (selectedId !== null) {
              if (opt.id === currentQ.correctId) stateClass = 'option-correct';
              else if (opt.id === selectedId) stateClass = 'option-wrong';
              else stateClass = 'option-dim';
            }

            return (
              <button
                key={opt.id}
                className={`quiz-option ${stateClass}`}
                onClick={() => handleSelect(opt.id)}
                disabled={selectedId !== null}
              >
                <span className="option-letter">{String.fromCharCode(65 + idx)}</span>
                <span className="option-text">{opt.label}</span>
                {selectedId !== null && opt.id === currentQ.correctId && (
                  <CheckCircle2 size={18} className="text-success option-icon" />
                )}
                {selectedId !== null &&
                  opt.id === selectedId &&
                  opt.id !== currentQ.correctId && (
                    <XCircle size={18} className="text-danger option-icon" />
                  )}
              </button>
            );
          })}
        </div>

        {selectedId !== null && (
          <div className="quiz-footer">
            {currentQ.card.example && quizType === 'definition' && (
              <p className="quiz-extra-example">
                <strong>Példa:</strong> {currentQ.card.example}
              </p>
            )}
            <button className="btn btn-primary" onClick={handleNext}>
              {qIndex + 1 >= questions.length ? 'Eredmény megtekintése' : 'Következő kérdés'}{' '}
              <ArrowRight size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
