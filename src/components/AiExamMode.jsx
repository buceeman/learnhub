import React, { useState } from 'react';
import {
  Sparkles,
  Key,
  Loader2,
  CheckCircle2,
  XCircle,
  ArrowRight,
  RotateCcw,
  AlertCircle,
  Shuffle,
} from 'lucide-react';
import { generateExamScenariosWithAI } from '../utils/gemini';

export default function AiExamMode({ deck, apiKey, model, onOpenSettings }) {
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [qIndex, setQIndex] = useState(0);
  const [selected, setSelected] = useState(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  const handleGenerate = async () => {
    if (!apiKey) {
      onOpenSettings();
      return;
    }
    setLoading(true);
    setError('');
    setQuestions([]);
    setQIndex(0);
    setSelected(null);
    setScore(0);
    setFinished(false);

    try {
      const raw = await generateExamScenariosWithAI(apiKey, model, deck.cards);
      const valid = Array.isArray(raw)
        ? raw.filter(
            (q) =>
              q &&
              typeof q.scenario === 'string' &&
              Array.isArray(q.options) &&
              q.options.length > 0 &&
              typeof q.correctIndex === 'number'
          )
        : [];
      if (valid.length === 0) {
        throw new Error('A Gemini nem adott vissza érvényes kérdéslistát.');
      }
      setQuestions(valid);
    } catch (err) {
      setError(err.message || 'Hiba a vizsgakérdések generálása közben.');
    } finally {
      setLoading(false);
    }
  };

  if (!apiKey) {
    return (
      <div className="empty-study">
        <Sparkles size={42} className="text-accent" />
        <h3>Gemini 3.5 Flash Lite Vizsgaszimulátor</h3>
        <p>
          Add meg a Gemini API kulcsodat a beállításokban, és az AI életszerű, egyetemi
          esettanulmány-kérdéseket generál a feltöltött fogalmaidból!
        </p>
        <button className="btn btn-primary" onClick={onOpenSettings}>
          <Key size={16} /> API kulcs beállítása
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="empty-study">
        <Loader2 size={40} className="spin text-accent" />
        <h3>Vizsgakérdések összeállítása ({model})...</h3>
        <p>A Gemini életszerű magyar esettanulmányokat készít a paklid fogalmaiból.</p>
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="empty-study">
        <Sparkles size={42} className="text-accent" />
        <h3>AI Vizsgaszimulátor</h3>
        <p>
          A <strong>{model}</strong> modell 4 egyedi, szituációs vizsgakérdést készít a{' '}
          <em>{deck.title}</em> pakli fogalmaiból, hogy ne csak bemagold, hanem alkalmazni is
          tudd őket.
        </p>
        {error && (
          <div className="alert-error">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}
        <button className="btn btn-primary btn-lg" onClick={handleGenerate}>
          <Sparkles size={16} /> 4 vizsgakérdés generálása
        </button>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="empty-study">
        <CheckCircle2 size={44} className="text-success" />
        <h3>Vizsgaszimuláció teljesítve!</h3>
        <p>
          Eredményed: <strong>{score} / {questions.length}</strong> helyes válasz
        </p>
        <button className="btn btn-primary" onClick={handleGenerate}>
          <RotateCcw size={16} /> Új kérdéssor generálása
        </button>
      </div>
    );
  }

  const current = questions[qIndex];

  const handleSelect = (idx) => {
    if (selected !== null) return;
    setSelected(idx);
    if (idx === current.correctIndex) {
      setScore((s) => s + 1);
    }
  };

  const handleNext = () => {
    if (qIndex + 1 >= questions.length) {
      setFinished(true);
    } else {
      setQIndex((i) => i + 1);
      setSelected(null);
    }
  };

  return (
    <div className="study-container">
      <div className="study-toolbar">
        <div className="study-meta">
          <span className="pill pill-ai">
            <Sparkles size={13} /> {model}
          </span>
          <span className="pill">
            Esettanulmány: <strong>{qIndex + 1} / {questions.length}</strong>
          </span>
        </div>
        <button className="btn btn-sm btn-ghost" onClick={handleGenerate}>
          <Shuffle size={14} /> Keverés és újragenerálás
        </button>
      </div>

      <div className="quiz-card">
        <span className="card-side-badge">Vizsgahelyzet / Esettanulmány</span>
        <p className="ai-scenario-text">{current.scenario}</p>

        <div className="quiz-options">
          {current.options.map((opt, idx) => {
            let stateClass = '';
            if (selected !== null) {
              if (idx === current.correctIndex) stateClass = 'option-correct';
              else if (idx === selected) stateClass = 'option-wrong';
              else stateClass = 'option-dim';
            }
            return (
              <button
                key={idx}
                className={`quiz-option ${stateClass}`}
                onClick={() => handleSelect(idx)}
                disabled={selected !== null}
              >
                <span className="option-letter">{String.fromCharCode(65 + idx)}</span>
                <span className="option-text">{opt}</span>
                {selected !== null && idx === current.correctIndex && (
                  <CheckCircle2 size={18} className="text-success option-icon" />
                )}
                {selected !== null && idx === selected && idx !== current.correctIndex && (
                  <XCircle size={18} className="text-danger option-icon" />
                )}
              </button>
            );
          })}
        </div>

        {selected !== null && (
          <div className="ai-explanation-box">
            <strong>Oktatói magyarázat ({current.relatedTerm}):</strong>
            <p>{current.explanation}</p>
            <div className="recall-next-row">
              <button className="btn btn-primary" onClick={handleNext}>
                {qIndex + 1 >= questions.length ? 'Befejezés' : 'Következő eset'}{' '}
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
