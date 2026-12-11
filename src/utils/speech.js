/**
 * Browser Web Speech API helper for Hungarian (hu-HU) text-to-speech.
 */
export function isSpeechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking() {
  if (!isSpeechSupported()) return;
  window.speechSynthesis.cancel();
}

export function speakHu(text) {
  if (!isSpeechSupported() || !text) return false;
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(String(text));
  utterance.lang = 'hu-HU';
  utterance.rate = 0.98;

  const voices = window.speechSynthesis.getVoices?.() || [];
  const huVoice = voices.find((v) => v.lang?.toLowerCase().startsWith('hu'));
  if (huVoice) {
    utterance.voice = huVoice;
  }

  window.speechSynthesis.speak(utterance);
  return true;
}
