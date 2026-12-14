import React, { useState, useRef } from 'react';
import {
  X,
  Key,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Download,
  Upload,
  ShieldCheck,
  Cloud,
  CloudUpload,
  CloudDownload,
} from 'lucide-react';
import { DEFAULT_GEMINI_MODEL, testGeminiConnection } from '../utils/gemini';
import { testGithubToken } from '../utils/gistSync';

export default function SettingsModal({
  isOpen,
  onClose,
  apiKey,
  model,
  githubToken,
  gistId,
  autoSync,
  lastSyncedAt,
  onSaveSettings,
  onExportBackup,
  onImportBackup,
  onPushGist,
  onPullGist,
}) {
  const [keyInput, setKeyInput] = useState(apiKey || '');
  const [modelInput, setModelInput] = useState(model || DEFAULT_GEMINI_MODEL);
  const [ghTokenInput, setGhTokenInput] = useState(githubToken || '');
  const [gistIdInput, setGistIdInput] = useState(gistId || '');
  const [autoSyncInput, setAutoSyncInput] = useState(Boolean(autoSync));
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [ghTesting, setGhTesting] = useState(false);
  const [ghTestResult, setGhTestResult] = useState(null);
  const [syncBusy, setSyncBusy] = useState(''); // 'push' | 'pull' | ''
  const [syncMsg, setSyncMsg] = useState(null);
  const [backupMsg, setBackupMsg] = useState('');
  const restoreInputRef = useRef(null);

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

  const handleTestGithub = async () => {
    setGhTesting(true);
    setGhTestResult(null);
    try {
      const user = await testGithubToken(ghTokenInput);
      setGhTestResult({ ok: true, message: `Sikeres kapcsolat: @${user.login}` });
    } catch (err) {
      setGhTestResult({ ok: false, message: err.message });
    } finally {
      setGhTesting(false);
    }
  };

  const handlePush = async () => {
    setSyncBusy('push');
    setSyncMsg(null);
    try {
      const result = await onPushGist?.(ghTokenInput.trim(), gistIdInput.trim());
      if (result?.gistId) {
        setGistIdInput(result.gistId);
      }
      setSyncMsg({ ok: true, message: 'Paklik sikeresen feltöltve a GitHub Gist-be!' });
    } catch (err) {
      setSyncMsg({ ok: false, message: err.message || 'Hiba a feltöltés során.' });
    } finally {
      setSyncBusy('');
    }
  };

  const handlePull = async () => {
    setSyncBusy('pull');
    setSyncMsg(null);
    try {
      const result = await onPullGist?.(ghTokenInput.trim(), gistIdInput.trim());
      if (result?.gistId) {
        setGistIdInput(result.gistId);
      }
      setSyncMsg({
        ok: true,
        message: `Sikeresen letöltve: ${result?.deckCount ?? 0} pakli.`,
      });
    } catch (err) {
      setSyncMsg({ ok: false, message: err.message || 'Hiba a letöltés során.' });
    } finally {
      setSyncBusy('');
    }
  };

  const handleRestoreFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupMsg('');
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!Array.isArray(data?.decks)) {
        throw new Error('Érvénytelen LearnHub mentésfájl.');
      }
      onImportBackup?.(data);
      setBackupMsg(`Sikeresen visszatöltve: ${data.decks.length} pakli.`);
    } catch (err) {
      setBackupMsg(err.message || 'Hiba a mentés visszatöltésekor.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = (e) => {
    e.preventDefault();
    onSaveSettings((prev) => ({
      ...prev,
      apiKey: keyInput.trim(),
      model: modelInput.trim() || DEFAULT_GEMINI_MODEL,
      githubToken: ghTokenInput.trim(),
      gistId: gistIdInput.trim(),
      autoSync: autoSyncInput,
    }));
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
              Gemini API kulcs, felhő szinkronizáció és helyi mentés beállításai.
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

          <div className="sync-section">
            <div className="sync-section-header">
              <Cloud size={17} className="text-accent-primary" />
              <div>
                <strong>Felhő szinkronizáció (GitHub Gist)</strong>
                <span>
                  Mentsd el a paklijaidat és az SM-2 haladásodat privát GitHub Gist-be, hogy minden
                  eszközödön elérd őket.
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="github-token-input" className="field-label">
                GitHub Personal Access Token (<code>gist</code> jogosultság)
              </label>
              <div className="input-row">
                <div className="input-with-icon">
                  <Key size={16} />
                  <input
                    id="github-token-input"
                    type="password"
                    className="text-input mono-input"
                    placeholder="ghp_... vagy github_pat_..."
                    value={ghTokenInput}
                    onChange={(e) => setGhTokenInput(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleTestGithub}
                  disabled={ghTesting || !ghTokenInput.trim()}
                >
                  {ghTesting ? <Loader2 size={16} className="spin" /> : 'Tesztelés'}
                </button>
              </div>
              <p className="field-help">
                Másik eszközön elég csak ugyanazt a tokent megadni — a rendszer automatikusan
                megkeresi a mentett LearnHub Gist-et.
              </p>
            </div>

            {ghTestResult && (
              <div className={ghTestResult.ok ? 'alert-success' : 'alert-error'}>
                {ghTestResult.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                <span>{ghTestResult.message}</span>
              </div>
            )}

            <div>
              <label htmlFor="gist-id-input" className="field-label">
                Gist azonosító (opcionális — automatikusan kitöltődik)
              </label>
              <input
                id="gist-id-input"
                type="text"
                className="text-input mono-input"
                placeholder="Üresen hagyva automatikusan megkeresi vagy létrehozza"
                value={gistIdInput}
                onChange={(e) => setGistIdInput(e.target.value)}
              />
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={autoSyncInput}
                onChange={(e) => setAutoSyncInput(e.target.checked)}
              />
              <span>Automatikus feltöltés a felhőbe változtatáskor</span>
            </label>

            <div className="backup-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handlePush}
                disabled={Boolean(syncBusy) || !ghTokenInput.trim()}
              >
                {syncBusy === 'push' ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <CloudUpload size={14} />
                )}
                Feltöltés felhőbe (Push)
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handlePull}
                disabled={Boolean(syncBusy) || !ghTokenInput.trim()}
              >
                {syncBusy === 'pull' ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <CloudDownload size={14} />
                )}
                Letöltés felhőből (Pull)
              </button>
            </div>

            {lastSyncedAt && (
              <p className="field-help">
                Utolsó szinkronizálás:{' '}
                <strong>{new Date(lastSyncedAt).toLocaleString('hu-HU')}</strong>
              </p>
            )}

            {syncMsg && (
              <div className={syncMsg.ok ? 'alert-success' : 'alert-error'}>
                {syncMsg.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                <span>{syncMsg.message}</span>
              </div>
            )}
          </div>

          <div className="divider" />

          <div className="backup-row">
            <div>
              <strong>Helyi mentés és visszatöltés (.json)</strong>
              <span>Exportáld vagy töltsd vissza a paklijaidat fájlként is.</span>
            </div>
            <div className="backup-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={onExportBackup}>
                <Download size={14} />
                Mentés
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => restoreInputRef.current?.click()}
              >
                <Upload size={14} />
                Visszatöltés
              </button>
              <input
                ref={restoreInputRef}
                type="file"
                accept=".json"
                hidden
                onChange={handleRestoreFile}
              />
            </div>
          </div>

          {backupMsg && <p className="field-help text-success">{backupMsg}</p>}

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
