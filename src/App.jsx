import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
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
  Flame,
  Calendar,
  Pencil,
  Check,
  X,
  CloudUpload,
  CloudDownload,
  Loader2,
} from 'lucide-react';
import { DEFAULT_GEMINI_MODEL } from './utils/gemini';
import { getDeckStats } from './utils/sm2';
import { parseSpreadsheetBuffer, detectColumnMapping, buildCardsFromRows } from './utils/importer';
import { pushToGist, pullFromGist, mergeDecks, mergeDailyStats } from './utils/gistSync';
import ImportModal from './components/ImportModal';
import SettingsModal from './components/SettingsModal';
import FlashcardMode from './components/FlashcardMode';
import ActiveRecallMode from './components/ActiveRecallMode';
import QuizMode from './components/QuizMode';
import MatchMode from './components/MatchMode';
import AiExamMode from './components/AiExamMode';

const STORAGE_DECKS_KEY = 'learnhub_decks_v1';
const STORAGE_SETTINGS_KEY = 'learnhub_settings_v1';
const STORAGE_DAILY_KEY = 'learnhub_daily_v1';

function formatLocalDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTodayStr() {
  return formatLocalDate(new Date());
}

function getYesterdayStr() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return formatLocalDate(d);
}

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
    const defaults = {
      apiKey: '',
      model: DEFAULT_GEMINI_MODEL,
      useAiGrading: true,
      githubToken: '',
      gistId: '',
      autoSync: false,
      lastSyncedAt: null,
    };
    try {
      const saved = localStorage.getItem(STORAGE_SETTINGS_KEY);
      return saved ? { ...defaults, ...JSON.parse(saved) } : defaults;
    } catch {
      return defaults;
    }
  });

  const [dailyStats, setDailyStats] = useState(() => {
    const today = getTodayStr();
    try {
      const saved = localStorage.getItem(STORAGE_DAILY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.date === today) return parsed;
        const yesterday = getYesterdayStr();
        const streak = parsed.lastStudyDate === yesterday ? parsed.streak || 0 : 0;
        return { date: today, reviewed: 0, streak, lastStudyDate: parsed.lastStudyDate || null };
      }
    } catch {
      // ignore
    }
    return { date: today, reviewed: 0, streak: 0, lastStudyDate: null };
  });

  const [activeDeckId, setActiveDeckId] = useState(() => decks[0]?.id || null);
  const [activeMode, setActiveMode] = useState('flashcards');
  const [importOpen, setImportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sampleLoading, setSampleLoading] = useState(false);
  const [sampleError, setSampleError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [editingCardId, setEditingCardId] = useState(null);
  const [editDraft, setEditDraft] = useState({ term: '', definition: '', example: '' });

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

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

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DAILY_KEY, JSON.stringify(dailyStats));
    } catch {
      // ignore quota errors
    }
  }, [dailyStats]);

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
    if (activeDeck?.id === deckId) {
      setActiveDeckId(remaining[0]?.id || null);
      setEditingCardId(null);
    }
  };

  const recordReview = () => {
    const today = getTodayStr();
    const yesterday = getYesterdayStr();
    setDailyStats((prev) => {
      const isSameDay = prev.date === today;
      const baseReviewed = isSameDay ? prev.reviewed : 0;
      let nextStreak = prev.streak || 0;
      if (prev.lastStudyDate !== today) {
        nextStreak = prev.lastStudyDate === yesterday ? nextStreak + 1 : 1;
      }
      return {
        date: today,
        reviewed: baseReviewed + 1,
        streak: Math.max(1, nextStreak),
        lastStudyDate: today,
      };
    });
  };

  const handleUpdateCard = (deckId, cardId, patch) => {
    if (patch.sm2) {
      recordReview();
    }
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

  const handleMergeDeck = (targetDeckId, incomingCards) => {
    setDecks((prev) =>
      prev.map((deck) => {
        if (deck.id !== targetDeckId) return deck;
        const norm = (s) => String(s || '').trim().toLowerCase();
        const existingMap = new Map(deck.cards.map((c) => [norm(c.term), c]));
        const merged = [];
        const seen = new Set();

        for (const inc of incomingCards) {
          const key = norm(inc.term);
          seen.add(key);
          const old = existingMap.get(key);
          if (old) {
            merged.push({
              ...old,
              definition: inc.definition,
              example: inc.example,
            });
          } else {
            merged.push(inc);
          }
        }
        // Keep any existing cards not in the new import
        for (const old of deck.cards) {
          if (!seen.has(norm(old.term))) {
            merged.push(old);
          }
        }
        return { ...deck, cards: merged };
      })
    );
    setActiveDeckId(targetDeckId);
  };

  const handleSetExamDate = (deckId, examDate) => {
    setDecks((prev) =>
      prev.map((d) => (d.id === deckId ? { ...d, examDate } : d))
    );
  };

  const handleQuickLoadSample = async () => {
    setSampleLoading(true);
    setSampleError('');
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}szocialpolitika-minta.xlsx`);
      if (!res.ok) {
        throw new Error('A mintafájl nem tölthető be.');
      }
      const buffer = await res.arrayBuffer();
      const parsed = await parseSpreadsheetBuffer(buffer, 'Szociálpolitikai fogalmak');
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
    } catch (err) {
      setSampleError(err.message || 'Hiba történt a mintafájl betöltésekor.');
    } finally {
      setSampleLoading(false);
    }
  };

  const handleExportBackup = () => {
    const blob = new Blob(
      [JSON.stringify({ decks, dailyStats, exportedAt: Date.now() }, null, 2)],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `learnhub-mentes-${getTodayStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = useCallback((data) => {
    if (Array.isArray(data.decks)) {
      setDecks(data.decks);
      setActiveDeckId(data.decks[0]?.id || null);
    }
    if (data.dailyStats && data.dailyStats.date === getTodayStr()) {
      setDailyStats(data.dailyStats);
    }
  }, []);

  const [syncBusy, setSyncBusy] = useState(''); // 'push' | 'pull' | ''
  const [syncNotice, setSyncNotice] = useState('');
  const isFirstRenderRef = useRef(true);
  const skipNextAutoSyncRef = useRef(false);

  const handlePushGist = useCallback(
    async (tokenOverride, gistIdOverride) => {
      const token = (tokenOverride ?? settings.githubToken ?? '').trim();
      const targetGistId = (gistIdOverride ?? settings.gistId ?? '').trim();
      setSyncBusy('push');
      setSyncNotice('');
      try {
        const result = await pushToGist({
          token,
          gistId: targetGistId,
          payload: {
            version: 1,
            decks,
            dailyStats,
            syncedAt: Date.now(),
          },
        });
        setSettings((prev) => ({
          ...prev,
          githubToken: token,
          gistId: result.gistId,
          lastSyncedAt: result.updatedAt,
        }));
        setSyncNotice('Felhőbe mentve');
        return result;
      } catch (err) {
        setSyncNotice(err.message || 'Szinkron hiba');
        throw err;
      } finally {
        setSyncBusy('');
      }
    },
    [settings.githubToken, settings.gistId, decks, dailyStats]
  );

  const handlePullGist = useCallback(
    async (tokenOverride, gistIdOverride) => {
      const token = (tokenOverride ?? settings.githubToken ?? '').trim();
      const targetGistId = (gistIdOverride ?? settings.gistId ?? '').trim();
      setSyncBusy('pull');
      setSyncNotice('');
      try {
        const result = await pullFromGist({
          token,
          gistId: targetGistId,
        });
        skipNextAutoSyncRef.current = true;
        let mergedCount = result.data.decks.length;
        setDecks((prev) => {
          const merged = mergeDecks(prev, result.data.decks);
          mergedCount = merged.length;
          return merged;
        });
        setActiveDeckId((prevId) => prevId || result.data.decks[0]?.id || null);
        if (result.data.dailyStats) {
          setDailyStats((prev) =>
            mergeDailyStats(prev, result.data.dailyStats, getTodayStr())
          );
        }
        setSettings((prev) => ({
          ...prev,
          githubToken: token,
          gistId: result.gistId,
          lastSyncedAt: result.updatedAt,
        }));
        setSyncNotice(`Összefésülve (${mergedCount} pakli)`);
        return {
          ...result,
          deckCount: mergedCount,
        };
      } catch (err) {
        setSyncNotice(err.message || 'Letöltési hiba');
        throw err;
      } finally {
        setSyncBusy('');
      }
    },
    [settings.githubToken, settings.gistId]
  );

  // Auto-push to GitHub Gist when decks or dailyStats change (debounced)
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    if (skipNextAutoSyncRef.current) {
      skipNextAutoSyncRef.current = false;
      return;
    }
    if (!settings.autoSync || !settings.githubToken?.trim()) {
      return;
    }

    const timer = setTimeout(() => {
      handlePushGist().catch(() => {
        // Error notice is already captured in syncNotice
      });
    }, 3000);

    return () => clearTimeout(timer);
  }, [decks, dailyStats, settings.autoSync, settings.githubToken, handlePushGist]);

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
          <span className="pill streak-pill" title="Mai átnézett kártyák és tanulási sorozat">
            <Flame size={14} className="text-accent" />
            <span>
              Ma: <strong>{dailyStats.reviewed}</strong>
              {dailyStats.streak > 0 ? ` · ${dailyStats.streak} nap` : ''}
            </span>
          </span>
          {settings.githubToken && (
            <div className="sync-group" title={syncNotice || 'GitHub Gist felhő szinkronizáció'}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => handlePushGist().catch(() => {})}
                disabled={Boolean(syncBusy)}
                title="Feltöltés felhőbe (Push)"
              >
                {syncBusy === 'push' ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <CloudUpload size={14} />
                )}
                <span>Mentés</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => handlePullGist().catch(() => {})}
                disabled={Boolean(syncBusy)}
                title="Letöltés felhőből (Pull)"
              >
                {syncBusy === 'pull' ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <CloudDownload size={14} />
                )}
                <span>Betöltés</span>
              </button>
            </div>
          )}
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
            <span>{settings.apiKey ? 'Gemini Aktív' : 'Beállítások'}</span>
            {(settings.apiKey || settings.githubToken) && <span className="status-dot" />}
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
                      onClick={() => {
                        setActiveDeckId(deck.id);
                        setEditingCardId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveDeckId(deck.id);
                          setEditingCardId(null);
                        }
                      }}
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

              {sampleError && <p className="inline-error">{sampleError}</p>}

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

                <div className="exam-planner">
                  <label htmlFor="exam-date-input" className="exam-label">
                    <Calendar size={14} /> Vizsga:
                  </label>
                  <input
                    id="exam-date-input"
                    type="date"
                    className="text-input exam-date-input"
                    value={activeDeck.examDate || ''}
                    onChange={(e) => handleSetExamDate(activeDeck.id, e.target.value)}
                  />
                  {activeDeck.examDate && (() => {
                    const [ey, em, ed] = activeDeck.examDate.split('-').map(Number);
                    const examEnd = new Date(ey, em - 1, ed, 23, 59, 59, 999).getTime();
                    const diffDays = Math.ceil((examEnd - now) / 86400000);
                    if (diffDays <= 0) {
                      return <span className="pill due-highlight">Ma / elmúlt</span>;
                    }
                    const remainingToLearn = Math.max(
                      1,
                      activeStats.total - activeStats.masteredCount
                    );
                    const perDay = Math.ceil(remainingToLearn / diffDays);
                    return (
                      <span className="pill">
                        <strong>{diffDays} nap</strong> · ~{perDay} kártya/nap
                      </span>
                    );
                  })()}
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
                    key={activeDeck.id}
                    deck={activeDeck}
                    onUpdateCard={handleUpdateCard}
                    apiKey={settings.apiKey}
                    model={settings.model}
                    onOpenSettings={() => setSettingsOpen(true)}
                    dailyReviewed={dailyStats.reviewed}
                  />
                )}
                {activeMode === 'recall' && (
                  <ActiveRecallMode
                    key={activeDeck.id}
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
                  <QuizMode key={activeDeck.id} deck={activeDeck} onUpdateCard={handleUpdateCard} />
                )}
                {activeMode === 'match' && <MatchMode key={activeDeck.id} deck={activeDeck} />}
                {activeMode === 'ai-exam' && (
                  <AiExamMode
                    key={activeDeck.id}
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
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCards.map((c) => {
                            const mastered =
                              (c.sm2?.interval || 0) >= 6 && (c.sm2?.repetition || 0) >= 2;
                            const isEditing = editingCardId === c.id;
                            return (
                              <tr key={c.id}>
                                <td className="td-term">
                                  {isEditing ? (
                                    <input
                                      className="text-input"
                                      value={editDraft.term}
                                      onChange={(e) =>
                                        setEditDraft({ ...editDraft, term: e.target.value })
                                      }
                                    />
                                  ) : (
                                    c.term
                                  )}
                                </td>
                                <td>
                                  {isEditing ? (
                                    <textarea
                                      className="text-input"
                                      rows={2}
                                      value={editDraft.definition}
                                      onChange={(e) =>
                                        setEditDraft({ ...editDraft, definition: e.target.value })
                                      }
                                    />
                                  ) : (
                                    c.definition
                                  )}
                                </td>
                                <td className="td-example">
                                  {isEditing ? (
                                    <textarea
                                      className="text-input"
                                      rows={2}
                                      value={editDraft.example}
                                      onChange={(e) =>
                                        setEditDraft({ ...editDraft, example: e.target.value })
                                      }
                                    />
                                  ) : (
                                    c.example || '—'
                                  )}
                                </td>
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
                                <td className="td-actions">
                                  {isEditing ? (
                                    <div className="row-edit-actions">
                                      <button
                                        className="icon-btn text-success"
                                        title="Mentés"
                                        onClick={() => {
                                          if (editDraft.term.trim() && editDraft.definition.trim()) {
                                            handleUpdateCard(activeDeck.id, c.id, {
                                              term: editDraft.term.trim(),
                                              definition: editDraft.definition.trim(),
                                              example: editDraft.example.trim(),
                                            });
                                          }
                                          setEditingCardId(null);
                                        }}
                                      >
                                        <Check size={16} />
                                      </button>
                                      <button
                                        className="icon-btn"
                                        title="Mégse"
                                        onClick={() => setEditingCardId(null)}
                                      >
                                        <X size={16} />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      className="icon-btn"
                                      title="Kártya szerkesztése"
                                      onClick={() => {
                                        setEditingCardId(c.id);
                                        setEditDraft({
                                          term: c.term,
                                          definition: c.definition,
                                          example: c.example || '',
                                        });
                                      }}
                                    >
                                      <Pencil size={15} />
                                    </button>
                                  )}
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
        onMergeDeck={handleMergeDeck}
        existingDecks={decks}
      />

      {settingsOpen && (
        <SettingsModal
          isOpen={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          apiKey={settings.apiKey}
          model={settings.model}
          githubToken={settings.githubToken}
          gistId={settings.gistId}
          autoSync={settings.autoSync}
          lastSyncedAt={settings.lastSyncedAt}
          onSaveSettings={setSettings}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onPushGist={handlePushGist}
          onPullGist={handlePullGist}
        />
      )}
    </div>
  );
}
