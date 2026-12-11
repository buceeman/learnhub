import React, { useState, useEffect, useMemo } from 'react';
import {
  BookOpen,
  Plus,
  Settings,
  Layers,
  PenLine,
  CheckSquare,
  Grid2x2,
  Sparkles,
  List,
  Trash2,
  Search,
  FileSpreadsheet,
  GraduationCap,
} from 'lucide-react';
import { DEFAULT_GEMINI_MODEL } from './utils/gemini';
import { getDeckStats } from './utils/sm2';
import { parseSpreadsheetBuffer, detectColumnMapping, buildCardsFromRows } from './utils/importer';
import ImportModal from './components/ImportModal';
import SettingsModal from './components/SettingsModal';
import FlashcardMode from './components/FlashcardMode';
import ActiveRecallMode from './components/ActiveRecallMode';
import QuizMode from './components/QuizMode';
import MatchMode from './components/MatchMode';
import AiExamMode from './components/AiExamMode';

const STORAGE_DECKS_KEY = 'learnhub_decks_v1';
const STORAGE_SETTINGS_KEY = 'learnhub_settings_v1';

const STUDY_MODES = [
  { id: 'flashcards', label: 'Tanulókártyák', icon: Layers },
  { id: 'recall', label: 'Aktív felidézés', icon: PenLine },
  { id: 'quiz', label: 'Kvíz', icon: CheckSquare },
  { id: 'match', label: 'Párosító', icon: Grid2x2 },
  { id: 'ai-exam', label: 'AI Vizsgaszimulátor', icon: Sparkles },
  { id: 'browse', label: 'Fogalomtár', icon: List },
];

export default function App() {
  const [decks, setDecks] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_DECKS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SETTINGS_KEY);
      return saved
        ? { useAiGrading: true, ...JSON.parse(saved) }
        : { apiKey: '', model: DEFAULT_GEMINI_MODEL, useAiGrading: true };
    } catch {
      return { apiKey: '', model: DEFAULT_GEMINI_MODEL, useAiGrading: true };
    }
  });

  const [activeDeckId, setActiveDeckId] = useState(() => decks[0]?.id || null);
  const [activeMode, setActiveMode] = useState('flashcards');
  const [importOpen, setImportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sampleLoading, setSampleLoading] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DECKS_KEY, JSON.stringify(decks));
    } catch {
      // ignore quota errors
    }
  }, [decks]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore quota errors
    }
  }, [settings]);

  const activeDeck = useMemo(
    () => decks.find((d) => d.id === activeDeckId) || decks[0] || null,
    [decks, activeDeckId]
  );

  const activeStats = useMemo(
    () => (activeDeck ? getDeckStats(activeDeck.cards) : null),
    [activeDeck]
  );

  const handleImportDeck = (newDeck) => {
    setDecks((prev) => [newDeck, ...prev]);
    setActiveDeckId(newDeck.id);
    setActiveMode('flashcards');
  };

  const handleDeleteDeck = (deckId, e) => {
    e.stopPropagation();
    const remaining = decks.filter((d) => d.id !== deckId);
    setDecks(remaining);
    if (activeDeckId === deckId) {
      setActiveDeckId(remaining[0]?.id || null);
    }
  };

  const handleUpdateCard = (deckId, cardId, patch) => {
    setDecks((prev) =>
      prev.map((deck) => {
        if (deck.id !== deckId) return deck;
        return {
          ...deck,
          cards: deck.cards.map((card) =>
            card.id === cardId ? { ...card, ...patch } : card
          ),
        };
      })
    );
  };

  const handleQuickLoadSample = async () => {
    setSampleLoading(true);
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}szocialpolitika-minta.xlsx`);
      const buffer = await res.arrayBuffer();
      const parsed = parseSpreadsheetBuffer(buffer, 'Szociálpolitikai fogalmak');
      const sheetName = parsed.sheetNames[0];
      const sheet = parsed.sheets[sheetName];
      const mapping = detectColumnMapping(sheet.headers);
      const cards = buildCardsFromRows(sheet.rows, mapping);
      handleImportDeck({
        id: `deck_${Date.now()}`,
        title: 'Szociálpolitikai fogalmak',
        source: 'szocialpolitika-minta.xlsx',
        createdAt: Date.now(),
        cards,
      });
    } finally {
      setSampleLoading(false);
    }
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify({ decks, exportedAt: Date.now() }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `learnhub-mentes-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredCards = useMemo(() => {
    if (!activeDeck) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeDeck.cards;
    return activeDeck.cards.filter(
      (c) =>
        c.term.toLowerCase().includes(q) ||
        c.definition.toLowerCase().includes(q) ||
        (c.example && c.example.toLowerCase().includes(q))
    );
  }, [activeDeck, searchQuery]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <GraduationCap size={20} />
          </div>
          <div>
            <span className="brand-name">LearnHub</span>
            <span className="brand-tag">Egyetemi tanulótárs</span>
          </div>
        </div>

        <div className="topbar-actions">
          <button
            id="btn-open-import"
            className="btn btn-primary"
            onClick={() => setImportOpen(true)}
          >
            <Plus size={16} />
            Excel / Google Sheet
          </button>
          <button
            id="btn-open-settings"
            className="btn btn-secondary"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings size={16} />
            <span>{settings.apiKey ? 'Gemini Aktív' : 'API kulcs'}</span>
            {settings.apiKey && <span className="status-dot" />}
          </button>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <div className="sidebar-header">
            <h2>Paklijaid</h2>
            <span className="deck-count">{decks.length}</span>
          </div>

          {decks.length === 0 ? (
            <div className="sidebar-empty">
              <p>Még nincs importált tananyagod.</p>
            </div>
          ) : (
            <ul className="deck-list">
              {decks.map((deck) => {
                const stats = getDeckStats(deck.cards);
                const isActive = activeDeck?.id === deck.id;
                return (
                  <li key={deck.id}>
                    <div
                      className={`deck-item ${isActive ? 'active' : ''}`}
                      onClick={() => setActiveDeckId(deck.id)}
                      role="button"
                      tabIndex={0}
                    >
                      <div className="deck-item-top">
                        <strong>{deck.title}</strong>
                        <button
                          className="deck-delete-btn"
                          onClick={(e) => handleDeleteDeck(deck.id, e)}
                          title="Pakli törlése"
                          aria-label="Pakli törlése"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <div className="deck-item-meta">
                        <span>{stats.total} kártya</span>
                        <span>·</span>
                        <span className={stats.dueCount > 0 ? 'due-highlight' : ''}>
                          {stats.dueCount} esedékes
                        </span>
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-fill"
                          style={{ width: `${stats.masteryPercent}%` }}
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <main className="main-stage">
          {!activeDeck ? (
            <section className="welcome-hero">
              <div className="welcome-badge">
                <BookOpen size={15} /> Magyar nyelvű aktív tanulás &amp; SM-2 ismétlés
              </div>
              <h1>Alakítsd az egyetemi jegyzeteidet villámgyors tudássá.</h1>
              <p className="welcome-lead">
                Tölts fel egy Excel (.xlsx) fájlt vagy illessz be egy Google Táblázat linket. A
                LearnHub automatikusan tanulókártyákat, aktív felidézési feladatokat, kvízeket és{' '}
                <strong>Gemini 3.5 Flash Lite</strong> vizsgaesettanulmányokat készít belőle.
              </p>

              <div className="welcome-cta-row">
                <button
                  className="btn btn-primary btn-lg"
                  onClick={() => setImportOpen(true)}
                >
                  <FileSpreadsheet size={18} />
                  Excel vagy Google Táblázat importálása
                </button>
                <button
                  className="btn btn-secondary btn-lg"
                  onClick={handleQuickLoadSample}
                  disabled={sampleLoading}
                >
                  <Sparkles size={18} />
                  {sampleLoading
                    ? 'Betöltés...'
                    : 'Próbáld ki: Szociálpolitikai fogalmak (118 kártya)'}
                </button>
              </div>

              <div className="method-cards">
                <div className="method-card">
                  <strong>SM-2 Időközönkénti ismétlés</strong>
                  <p>
                    Csak azt kérdezi vissza gyakran, amit még nem tudsz biztosan — maximalizálja a
                    megtartást kevesebb idő alatt.
                  </p>
                </div>
                <div className="method-card">
                  <strong>Aktív felidézés (Active Recall)</strong>
                  <p>
                    Írd le saját szavaiddal a definíciót, a Gemini 3.5 Flash Lite pedig tartalmilag
                    értékeli a válaszodat.
                  </p>
                </div>
                <div className="method-card">
                  <strong>Példa-felismerő &amp; AI Vizsga</strong>
                  <p>
                    Valós szituációkon és példákon keresztül gyakorolhatod az alkalmazást, nem csak
                    a szóról szóra magolást.
                  </p>
                </div>
              </div>
            </section>
          ) : (
            <div className="deck-workspace">
              <div className="deck-header">
                <div>
                  <h1>{activeDeck.title}</h1>
                  <p className="deck-subtitle">
                    {activeStats.total} fogalom · {activeStats.masteredCount} elsajátítva (
                    {activeStats.masteryPercent}%) · {activeStats.dueCount} esedékes
                  </p>
                </div>
              </div>

              <nav className="mode-tabs" aria-label="Tanulási módok">
                {STUDY_MODES.map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      id={`tab-${m.id}`}
                      className={`mode-tab ${activeMode === m.id ? 'active' : ''}`}
                      onClick={() => setActiveMode(m.id)}
                    >
                      <Icon size={16} />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="mode-stage">
                {activeMode === 'flashcards' && (
                  <FlashcardMode
                    deck={activeDeck}
                    onUpdateCard={handleUpdateCard}
                    apiKey={settings.apiKey}
                    model={settings.model}
                    onOpenSettings={() => setSettingsOpen(true)}
                  />
                )}
                {activeMode === 'recall' && (
                  <ActiveRecallMode
                    deck={activeDeck}
                    onUpdateCard={handleUpdateCard}
                    apiKey={settings.apiKey}
                    model={settings.model}
                    useAiGrading={settings.useAiGrading !== false}
                    onToggleAiGrading={() =>
                      setSettings((s) => ({
                        ...s,
                        useAiGrading: s.useAiGrading === false,
                      }))
                    }
                    onOpenSettings={() => setSettingsOpen(true)}
                  />
                )}
                {activeMode === 'quiz' && (
                  <QuizMode deck={activeDeck} onUpdateCard={handleUpdateCard} />
                )}
                {activeMode === 'match' && <MatchMode deck={activeDeck} />}
                {activeMode === 'ai-exam' && (
                  <AiExamMode
                    deck={activeDeck}
                    apiKey={settings.apiKey}
                    model={settings.model}
                    onOpenSettings={() => setSettingsOpen(true)}
                  />
                )}
                {activeMode === 'browse' && (
                  <div className="browse-panel">
                    <div className="browse-search">
                      <Search size={16} />
                      <input
                        type="text"
                        className="text-input"
                        placeholder="Keresés fogalom, definíció vagy példa alapján..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                    </div>
                    <div className="browse-table-wrap">
                      <table className="browse-table">
                        <thead>
                          <tr>
                            <th>Fogalom</th>
                            <th>Definíció</th>
                            <th>Példa</th>
                            <th>Szint</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCards.map((c) => {
                            const mastered =
                              (c.sm2?.interval || 0) >= 6 && (c.sm2?.repetition || 0) >= 2;
                            return (
                              <tr key={c.id}>
                                <td className="td-term">{c.term}</td>
                                <td>{c.definition}</td>
                                <td className="td-example">{c.example || '—'}</td>
                                <td>
                                  <span
                                    className={`status-badge ${
                                      mastered
                                        ? 'badge-mastered'
                                        : c.sm2?.totalReviews
                                        ? 'badge-learning'
                                        : 'badge-new'
                                    }`}
                                  >
                                    {mastered
                                      ? 'Elsajátítva'
                                      : c.sm2?.totalReviews
                                      ? 'Tanulás alatt'
                                      : 'Új'}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      <ImportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onImportDeck={handleImportDeck}
      />

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        apiKey={settings.apiKey}
        model={settings.model}
        onSaveSettings={setSettings}
        onExportBackup={handleExportBackup}
      />
    </div>
  );
}
