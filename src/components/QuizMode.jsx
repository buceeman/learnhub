import React, { useState, useMemo } from 'react';
import { CheckCircle2, XCircle, ArrowRight, RotateCcw, Trophy } from 'lucide-react';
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
  const [roundKey, setRoundKey] = useState(0);
  const [qIndex, setQIndex] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  const questions = useMemo(
    () => buildQuizQuestions(deck.cards, quizType, Math.min(10, deck.cards.length)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deck.id, quizType, roundKey]
  );

  const restart = (newType = quizType) => {
    setQuizType(newType);
    setRoundKey((k) => k + 1);
    setQIndex(0);
    setSelectedId(null);
    setScore(0);
    setFinished(false);
  };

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
          <RotateCcw size={16} /> Új 10 kérdéses kör
        </button>
      </div>
    );
  }

  const currentQ = questions[qIndex];
  if (!currentQ) return null;

  const handleSelect = (optId) => {
    if (selectedId !== null) return;
    setSelectedId(optId);
    const isCorrect = optId === currentQ.correctId;
    if (isCorrect) setScore((s) => s + 1);
    onUpdateCard(deck.id, currentQ.card.id, {
      sm2: calculateSM2(currentQ.card.sm2, isCorrect ? 4 : 1),
    });
  };

  const handleNext = () => {
    if (qIndex + 1 >= questions.length) {
      setFinished(true);
    } else {
      setQIndex((i) => i + 1);
      setSelectedId(null);
    }
  };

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

        {hasExamples && (
          <div className="study-toggles">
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
          </div>
        )}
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
