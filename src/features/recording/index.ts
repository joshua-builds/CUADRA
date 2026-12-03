/**
 * Capturing the voice note and photos.
 *
 * Owner: [J]. Audio plus up to three photos. No mandatory video: it costs the
 * user data they pay for by the megabyte, it fails without signal, and filming
 * your own face is where people abandon the flow.
 *
 * Everything is compressed on the device before upload and counted against a
 * per-agreement budget. See .kiro/specs/consent-and-recording/.
 */

export const MAX_AUDIO_SECONDS = 120;
export const MAX_PHOTOS = 3;
/** Hard ceiling for one agreement's media, compressed. */
export const MEDIA_BUDGET_BYTES = 1_500_000;

export interface MediaItem {
  id: string;
  kind: 'audio' | 'photo';
  bytes: number;
  localUrl: string;
  /** Null until the upload succeeds. Set after the offline queue drains. */
  storagePath: string | null;
  sha256: string;
}

export async function startAudio(): Promise<MediaRecorder> {
  throw new Error('Not implemented: .kiro/specs/consent-and-recording/tasks.md');
}

export async function addPhoto(_file: File): Promise<MediaItem> {
  throw new Error('Not implemented: .kiro/specs/consent-and-recording/tasks.md');
}

/** Re-encodes to fit the budget. Fails loudly rather than silently uploading 10 MB. */
export async function compress(_item: MediaItem): Promise<MediaItem> {
  throw new Error('Not implemented: .kiro/specs/consent-and-recording/tasks.md');
}

export function remainingBudget(items: readonly MediaItem[]): number {
  return MEDIA_BUDGET_BYTES - items.reduce((total, item) => total + item.bytes, 0);
}