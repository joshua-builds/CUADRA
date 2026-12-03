/**
 * Text to speech for summaries and consent.
 *
 * Uses the platform voice, so there is no network cost and it works offline.
 * Quality varies by device, which is acceptable: the point is that a user who
 * reads little can still hear what they are agreeing to.
 *
 * Owner: [A].
 */

export function isSpeechAvailable(): boolean {
  return typeof globalThis.speechSynthesis !== 'undefined';
}

export function stopSpeaking(): void {
  if (isSpeechAvailable()) globalThis.speechSynthesis.cancel();
}

export function speak(text: string, lang = 'es-PE'): Promise<void> {
  if (!isSpeechAvailable()) return Promise.resolve();

  stopSpeaking();

  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    // Slightly slower than default: amounts and dates need to land.
    utterance.rate = 0.95;
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    globalThis.speechSynthesis.speak(utterance);
  });
}