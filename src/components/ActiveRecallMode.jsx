import React, { useState, useMemo } from 'react';
import { Send, Sparkles, CheckCircle2, XCircle, ArrowRight, Loader2, Cpu } from 'lucide-react';
import { calculateSM2, evaluateHungarianAnswerLocal } from '../utils/sm2';
import { evaluateAnswerWithAI } from '../utils/gemini';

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
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const aiActive = Boolean(apiKey) && useAiGrading;

  const cards = useMemo(() => {
    return [...deck.cards].sort(
      (a, b) => (a.sm2?.nextReview || 0) - (b.sm2?.nextReview || 0)
    );
  }, [deck.cards]);

  const card = cards[index % Math.max(1, cards.length)];

  if (!card) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!answer.trim() || loading) return;
    setLoading(true);
    setError('');

    try {
      let evaluation;
      if (aiActive) {
        evaluation = await evaluateAnswerWithAI(apiKey, model, {
          term: card.term,
          expectedDefinition: card.definition,
          userAnswer: answer,
        });
      } else {
        evaluation = evaluateHungarianAnswerLocal(answer, card.definition, card.term);
      }

      const normalizedEval = {
        ...evaluation,
        isCorrect: Boolean(evaluation.isCorrect) && Number(evaluation.score) >= 65,
      };
      setResult(normalizedEval);
      const quality = normalizedEval.score >= 85 ? 5 : normalizedEval.isCorrect ? 4 : 1;
      onUpdateCard(deck.id, card.id, { sm2: calculateSM2(card.sm2, quality) });
    } catch (err) {
      // Fallback to local evaluation if AI call fails
      const fallback = evaluateHungarianAnswerLocal(answer, card.definition, card.term);
      setResult(fallback);
      setError(`AI értékelés sikertelen (${err.message}), helyi kiértékelés használva.`);
    } finally {
      setLoading(false);
    }
  };

  const handleNext = () => {
    setAnswer('');
    setResult(null);
    setError('');
    setIndex((i) => (i + 1 >= cards.length ? 0 : i + 1));
  };

  return (
    <div className="study-container">
      <div className="study-toolbar">
        <div className="study-meta">
          <span className="pill">
            Kérdés: <strong>{(index % cards.length) + 1} / {cards.length}</strong>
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
      </div>

      <div className="recall-card">
        <span className="card-side-badge">Aktív felidézés — Írd le saját szavaiddal</span>
        <h2 className="recall-term">{card.term}</h2>
        <p className="recall-instruction">
          Mit jelent ez a fogalom? Fogalmazd meg röviden magyarul, emlékezetből!
        </p>

        <form onSubmit={handleSubmit} className="recall-form">
          <textarea
            className="recall-textarea"
            rows={4}
            placeholder="Írd ide a definíciót saját szavaiddal..."
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            disabled={!!result || loading}
          />

          {!result && (
            <div className="recall-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setResult({
                    score: 0,
                    isCorrect: false,
                    feedback: 'Kihagyva — nézd át a definíciót!',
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
              <span className="example-label">Elvárt definíció</span>
              <p>{card.definition}</p>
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
