import React, { useState, useEffect, useMemo, useRef } from 'react';
import { RotateCcw, Timer, Trophy, Shuffle } from 'lucide-react';

function createPairs(cards, pairCount = 6) {
  const chosen = [...cards].sort(() => Math.random() - 0.5).slice(0, pairCount);
  const terms = chosen
    .map((c) => ({ uid: `t_${c.id}`, cardId: c.id, type: 'term', text: c.term }))
    .sort(() => Math.random() - 0.5);
  const defs = chosen
    .map((c) => ({ uid: `d_${c.id}`, cardId: c.id, type: 'def', text: c.definition }))
    .sort(() => Math.random() - 0.5);
  return { terms, defs, total: chosen.length };
}

export default function MatchMode({ deck }) {
  const [roundKey, setRoundKey] = useState(0);
  const [selectedTerm, setSelectedTerm] = useState(null);
  const [selectedDef, setSelectedDef] = useState(null);
  const [matchedIds, setMatchedIds] = useState(new Set());
  const [wrongPair, setWrongPair] = useState(null);
  const [mistakes, setMistakes] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [done, setDone] = useState(false);
  const wrongTimerRef = useRef(null);

  const board = useMemo(
    () => createPairs(deck.cards, Math.min(6, deck.cards.length)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deck.id, roundKey]
  );

  useEffect(() => {
    return () => {
      if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (done) return;
    const timer = setInterval(() => setElapsed((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, [done, roundKey]);

  const restart = () => {
    if (wrongTimerRef.current) {
      clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = null;
    }
    setRoundKey((k) => k + 1);
    setSelectedTerm(null);
    setSelectedDef(null);
    setMatchedIds(new Set());
    setWrongPair(null);
    setMistakes(0);
    setElapsed(0);
    setDone(false);
  };

  const checkMatch = (termItem, defItem) => {
    if (termItem.cardId === defItem.cardId) {
      const next = new Set(matchedIds);
      next.add(termItem.cardId);
      setMatchedIds(next);
      setSelectedTerm(null);
      setSelectedDef(null);
      if (next.size === board.total) {
        setDone(true);
      }
    } else {
      setMistakes((m) => m + 1);
      setWrongPair({ termUid: termItem.uid, defUid: defItem.uid });
      if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = setTimeout(() => {
        wrongTimerRef.current = null;
        setWrongPair(null);
        setSelectedTerm(null);
        setSelectedDef(null);
      }, 500);
    }
  };

  const handleSelectTerm = (item) => {
    if (matchedIds.has(item.cardId) || wrongPair) return;
    setSelectedTerm(item);
    if (selectedDef) checkMatch(item, selectedDef);
  };

  const handleSelectDef = (item) => {
    if (matchedIds.has(item.cardId) || wrongPair) return;
    setSelectedDef(item);
    if (selectedTerm) checkMatch(selectedTerm, item);
  };

  if (deck.cards.length < 3) {
    return (
      <div className="empty-study">
        <h3>Legalább 3 kártya szükséges a párosító játékhoz.</h3>
      </div>
    );
  }

  return (
    <div className="study-container">
      <div className="study-toolbar">
        <div className="study-meta">
          <span className="pill">
            <Timer size={14} /> <strong>{elapsed} mp</strong>
          </span>
          <span className="pill">
            Párosítva: <strong>{matchedIds.size} / {board.total}</strong>
          </span>
          <span className="pill">
            Hibák: <strong>{mistakes}</strong>
          </span>
        </div>
        <button className="btn btn-sm btn-ghost" onClick={restart} title="Új véletlen párok keverése">
          <Shuffle size={14} /> Keverés / Új kör
        </button>
      </div>

      {done ? (
        <div className="empty-study">
          <Trophy size={44} className="text-accent" />
          <h3>Szép munka! Minden párt megtaláltál!</h3>
          <p>
            Idő: <strong>{elapsed} másodperc</strong> · Hibák: <strong>{mistakes}</strong>
          </p>
          <button className="btn btn-primary" onClick={restart}>
            <RotateCcw size={16} /> Következő 6 pár
          </button>
        </div>
      ) : (
        <div className="match-grid">
          <div className="match-col">
            <h4 className="match-col-title">Fogalmak</h4>
            {board.terms.map((item) => {
              const isMatched = matchedIds.has(item.cardId);
              const isSelected = selectedTerm?.uid === item.uid;
              const isWrong = wrongPair?.termUid === item.uid;
              return (
                <button
                  key={item.uid}
                  className={`match-tile match-term ${isMatched ? 'matched' : ''} ${
                    isSelected ? 'selected' : ''
                  } ${isWrong ? 'wrong' : ''}`}
                  onClick={() => handleSelectTerm(item)}
                  disabled={isMatched}
                >
                  {item.text}
                </button>
              );
            })}
          </div>

          <div className="match-col">
            <h4 className="match-col-title">Definíciók</h4>
            {board.defs.map((item) => {
              const isMatched = matchedIds.has(item.cardId);
              const isSelected = selectedDef?.uid === item.uid;
              const isWrong = wrongPair?.defUid === item.uid;
              return (
                <button
                  key={item.uid}
                  className={`match-tile match-def ${isMatched ? 'matched' : ''} ${
                    isSelected ? 'selected' : ''
                  } ${isWrong ? 'wrong' : ''}`}
                  onClick={() => handleSelectDef(item)}
                  disabled={isMatched}
                >
                  {item.text}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
