import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  Link2,
  FileSpreadsheet,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import {
  parseSpreadsheetBuffer,
  fetchGoogleSheet,
  detectColumnMapping,
  buildCardsFromRows,
} from '../utils/importer';

export default function ImportModal({
  isOpen,
  onClose,
  onImportDeck,
  onMergeDeck,
  existingDecks = [],
}) {
  const [tab, setTab] = useState('excel'); // 'excel' | 'gsheet'
  const [gsheetUrl, setGsheetUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [parsed, setParsed] = useState(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [deckTitle, setDeckTitle] = useState('');
  const [targetDeckId, setTargetDeckId] = useState('new');
  const [mapping, setMapping] = useState({ term: '', definition: '', example: '' });
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  if (!isOpen) return null;

  const resetState = () => {
    setError('');
    setParsed(null);
    setSelectedSheet('');
    setDeckTitle('');
    setTargetDeckId('new');
    setMapping({ term: '', definition: '', example: '' });
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleParsedData = (data, defaultTitle) => {
    setParsed(data);
    const firstSheet = data.sheetNames[0];
    setSelectedSheet(firstSheet);
    setDeckTitle(defaultTitle.replace(/\.(xlsx|xls|csv)$/i, '').replace(/_/g, ' '));
    setTargetDeckId('new');
    const detected = detectColumnMapping(data.sheets[firstSheet].headers);
    setMapping(detected);
    setError('');
  };

  const handleFile = async (file) => {
    if (!file) return;
    setLoading(true);
    setError('');
    try {
      const buffer = await file.arrayBuffer();
      const data = await parseSpreadsheetBuffer(buffer, file.name);
      handleParsedData(data, file.name);
    } catch (err) {
      setError(err.message || 'Nem sikerült beolvasni a fájlt.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSheetSubmit = async (e) => {
    e.preventDefault();
    if (!gsheetUrl.trim()) return;
    setLoading(true);
    setError('');
    try {
      const data = await fetchGoogleSheet(gsheetUrl);
      handleParsedData(data, 'Google Táblázat pakli');
    } catch (err) {
      setError(err.message || 'Hiba a Google Táblázat betöltésekor.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSample = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}szocialpolitika-minta.xlsx`);
      if (!res.ok) throw new Error('A mintafájl nem található.');
      const buffer = await res.arrayBuffer();
      const data = await parseSpreadsheetBuffer(buffer, 'Szociálpolitikai fogalmak');
      handleParsedData(data, 'Szociálpolitikai fogalmak');
    } catch (err) {
      setError(err.message || 'Hiba a minta betöltésekor.');
    } finally {
      setLoading(false);
    }
  };

  const handleSheetChange = (sheetName) => {
    setSelectedSheet(sheetName);
    const detected = detectColumnMapping(parsed.sheets[sheetName].headers);
    setMapping(detected);
  };

  const handleConfirmImport = () => {
    if (!parsed || !selectedSheet) return;
    if (!mapping.term || !mapping.definition) {
      setError('Válaszd ki legalább a Fogalom és a Definíció oszlopokat!');
      return;
    }

    const rows = parsed.sheets[selectedSheet].rows;
    const cards = buildCardsFromRows(rows, mapping);
    if (cards.length === 0) {
      setError('Nem található érvényes kártya a kiválasztott oszlopokkal.');
      return;
    }

    if (targetDeckId !== 'new' && onMergeDeck) {
      onMergeDeck(targetDeckId, cards);
    } else {
      onImportDeck({
        id: `deck_${Date.now()}`,
        title: deckTitle.trim() || 'Új tanulópakli',
        source: tab === 'gsheet' ? 'Google Táblázat' : parsed.fileName,
        createdAt: Date.now(),
        cards,
      });
    }
    resetState();
    onClose();
  };

  const currentSheetData = parsed && selectedSheet ? parsed.sheets[selectedSheet] : null;
  const previewRows = currentSheetData ? currentSheetData.rows.slice(0, 3) : [];

  return (
    <div className="modal-backdrop" onClick={handleClose}>
      <div
        className="modal-panel modal-lg"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="import-modal-title">Tananyag importálása</h2>
            <p className="modal-subtitle">
              Tölts fel Excel fájlt (.xlsx, .xls, .csv) vagy adj meg egy Google Táblázat linket.
            </p>
          </div>
          <button className="icon-btn" onClick={handleClose} aria-label="Bezárás">
            <X size={20} />
          </button>
        </div>

        {!parsed ? (
          <>
            <div className="segmented-tabs">
              <button
                className={`seg-tab ${tab === 'excel' ? 'active' : ''}`}
                onClick={() => {
                  setTab('excel');
                  setError('');
                }}
              >
                <FileSpreadsheet size={16} />
                Excel / CSV fájl
              </button>
              <button
                className={`seg-tab ${tab === 'gsheet' ? 'active' : ''}`}
                onClick={() => {
                  setTab('gsheet');
                  setError('');
                }}
              >
                <Link2 size={16} />
                Google Táblázat (URL)
              </button>
            </div>

            {tab === 'excel' ? (
              <div
                className={`dropzone ${isDragging ? 'dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  handleFile(file);
                }}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  hidden
                  onChange={(e) => {
                    handleFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <div className="dropzone-icon">
                  {loading ? <Loader2 size={28} className="spin" /> : <Upload size={28} />}
                </div>
                <p className="dropzone-title">
                  Húzd ide az Excel vagy CSV fájlt, vagy kattints a tallózáshoz
                </p>
                <p className="dropzone-hint">
                  Támogatott formátumok: .xlsx, .xls, .csv (teljes magyar ékezet-támogatás)
                </p>
              </div>
            ) : (
              <form onSubmit={handleGoogleSheetSubmit} className="gsheet-form">
                <label htmlFor="gsheet-url-input" className="field-label">
                  Google Táblázat megosztási linkje
                </label>
                <div className="input-row">
                  <input
                    id="gsheet-url-input"
                    type="url"
                    className="text-input"
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    value={gsheetUrl}
                    onChange={(e) => setGsheetUrl(e.target.value)}
                    required
                  />
                  <button type="submit" className="btn btn-primary" disabled={loading}>
                    {loading ? <Loader2 size={16} className="spin" /> : 'Beolvasás'}
                  </button>
                </div>
                <p className="field-help">
                  Fontos: A Google Táblázatban a <strong>Megosztás</strong> legyen{' '}
                  <em>„Bárki, aki rendelkezik a linkkel — Megtekintő”</em> beállításon.
                </p>
              </form>
            )}

            <div className="sample-banner">
              <div>
                <strong>Szeretnéd azonnal kipróbálni?</strong>
                <span>
                  Töltsd be a 118 fogalomból álló <em>Szociálpolitikai fogalmak</em> mintapaklit.
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleLoadSample}
                disabled={loading}
              >
                <Sparkles size={15} />
                Minta betöltése
              </button>
            </div>
          </>
        ) : (
          <div className="mapping-step">
            <div className="mapping-grid">
              {existingDecks.length > 0 && (
                <div>
                  <label htmlFor="target-deck-select" className="field-label">
                    Importálás módja
                  </label>
                  <select
                    id="target-deck-select"
                    className="text-input"
                    value={targetDeckId}
                    onChange={(e) => setTargetDeckId(e.target.value)}
                  >
                    <option value="new">+ Új pakli létrehozása</option>
                    {existingDecks.map((d) => (
                      <option key={d.id} value={d.id}>
                        Frissítés: {d.title} (haladás megtartásával)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {targetDeckId === 'new' && (
                <div>
                  <label htmlFor="deck-title-input" className="field-label">
                    Pakli neve
                  </label>
                  <input
                    id="deck-title-input"
                    type="text"
                    className="text-input"
                    value={deckTitle}
                    onChange={(e) => setDeckTitle(e.target.value)}
                  />
                </div>
              )}

              {parsed.sheetNames.length > 1 && (
                <div>
                  <label htmlFor="sheet-select" className="field-label">
                    Munkalap
                  </label>
                  <select
                    id="sheet-select"
                    className="text-input"
                    value={selectedSheet}
                    onChange={(e) => handleSheetChange(e.target.value)}
                  >
                    {parsed.sheetNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="mapping-columns">
              <div>
                <label className="field-label">Fogalom / Kérdés (Előlap) *</label>
                <select
                  className="text-input"
                  value={mapping.term}
                  onChange={(e) => setMapping({ ...mapping, term: e.target.value })}
                >
                  <option value="">-- Válassz oszlopot --</option>
                  {currentSheetData.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label">Definíció / Válasz (Hátlap) *</label>
                <select
                  className="text-input"
                  value={mapping.definition}
                  onChange={(e) => setMapping({ ...mapping, definition: e.target.value })}
                >
                  <option value="">-- Válassz oszlopot --</option>
                  {currentSheetData.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label">Példa / Kontextus (Opcionális)</label>
                <select
                  className="text-input"
                  value={mapping.example}
                  onChange={(e) => setMapping({ ...mapping, example: e.target.value })}
                >
                  <option value="">-- Nincs --</option>
                  {currentSheetData.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="preview-box">
              <div className="preview-header">
                <CheckCircle2 size={16} className="text-success" />
                <span>
                  Előnézet ({currentSheetData.rows.length} sor felismerve)
                </span>
              </div>
              <div className="preview-list">
                {previewRows.map((row, idx) => (
                  <div key={idx} className="preview-item">
                    <strong>{row[mapping.term] || '—'}</strong>
                    <p>{row[mapping.definition] || '—'}</p>
                    {mapping.example && row[mapping.example] && (
                      <small>Példa: {row[mapping.example]}</small>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={resetState}>
                Másik fájl választása
              </button>
              <button className="btn btn-primary" onClick={handleConfirmImport}>
                {targetDeckId === 'new' ? 'Pakli létrehozása' : 'Pakli frissítése'} (
                {currentSheetData.rows.length} sor)
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="alert-error">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}
      </div>
    </div>
  );
}
