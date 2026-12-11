import React, { useState } from 'react';
import { X, Key, CheckCircle2, AlertCircle, Loader2, Download, ShieldCheck } from 'lucide-react';
import { DEFAULT_GEMINI_MODEL, testGeminiConnection } from '../utils/gemini';

export default function SettingsModal({
  isOpen,
  onClose,
  apiKey,
  model,
  onSaveSettings,
  onExportBackup,
}) {
  const [keyInput, setKeyInput] = useState(apiKey || '');
  const [modelInput, setModelInput] = useState(model || DEFAULT_GEMINI_MODEL);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  if (!isOpen) return null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const reply = await testGeminiConnection(keyInput, modelInput);
      setTestResult({ ok: true, message: reply });
    } catch (err) {
      setTestResult({ ok: false, message: err.message });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e) => {
    e.preventDefault();
    onSaveSettings({
      apiKey: keyInput.trim(),
      model: modelInput.trim() || DEFAULT_GEMINI_MODEL,
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="settings-modal-title">AI és Beállítások</h2>
            <p className="modal-subtitle">
              Gemini API kulcs beállítása az intelligens értékeléshez és vizsgaszimulátorhoz.
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Bezárás">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSave} className="settings-form">
          <div>
            <label htmlFor="gemini-api-key" className="field-label">
              Gemini API kulcs
            </label>
            <div className="input-row">
              <div className="input-with-icon">
                <Key size={16} />
                <input
                  id="gemini-api-key"
                  type="password"
                  className="text-input"
                  placeholder="AIzaSy..."
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleTest}
                disabled={testing || !keyInput.trim()}
              >
                {testing ? <Loader2 size={16} className="spin" /> : 'Tesztelés'}
              </button>
            </div>
            <p className="field-help privacy-note">
              <ShieldCheck size={14} />A kulcs kizárólag a böngésződ helyi tárhelyén (localStorage)
              tárolódik, és közvetlenül a Google Gemini API-val kommunikál.
            </p>
          </div>

          <div>
            <label htmlFor="gemini-model-input" className="field-label">
              Gemini modell azonosító
            </label>
            <input
              id="gemini-model-input"
              type="text"
              className="text-input mono-input"
              value={modelInput}
              onChange={(e) => setModelInput(e.target.value)}
              placeholder={DEFAULT_GEMINI_MODEL}
            />
            <p className="field-help">
              Alapértelmezett: <code>gemini-3.5-flash-lite</code> (gyors és költséghatékony
              tanulási feladatokra).
            </p>
          </div>

          {testResult && (
            <div className={testResult.ok ? 'alert-success' : 'alert-error'}>
              {testResult.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{testResult.message}</span>
            </div>
          )}

          <div className="divider" />

          <div className="backup-row">
            <div>
              <strong>Tanulási előzmények mentése</strong>
              <span>Exportáld a paklijaidat és az SM-2 haladásodat JSON fájlba.</span>
            </div>
            <button type="button" className="btn btn-secondary" onClick={onExportBackup}>
              <Download size={15} />
              Mentés (.json)
            </button>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Mégse
            </button>
            <button type="submit" className="btn btn-primary">
              Beállítások mentése
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
