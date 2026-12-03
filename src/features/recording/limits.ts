/**
 * Limits on what one agreement may capture.
 *
 * Owner: [J]. Pure checks, no I/O, so they run before a byte is uploaded. The
 * result carries codes and numbers, never user-facing text: the screens own the
 * wording (see i18n-voice.md).
 *
 * Limits: MAX_AUDIO_SECONDS of audio, MAX_PHOTOS photos, and MEDIA_BUDGET_BYTES
 * for everything together. Prepaid data is the reason: the user pays per
 * megabyte, so nothing over the budget is uploaded silently.
 *
 * Sizes are the compressed sizes. Run these checks after compress(), not on the
 * raw camera file, which is usually several megabytes.
 *
 * The audio limit is strict: 120 s is accepted, 120.1 s is not. The recorder
 * should stop by itself with shouldStopAudio, so a clean recording never gets
 * here over the limit.
 */
import {
  MAX_AUDIO_SECONDS,
  MAX_PHOTOS,
  MEDIA_BUDGET_BYTES,
  remainingBudget,
  type MediaItem,
} from './index';

export type MediaCandidate =
  | { kind: 'audio'; bytes: number; seconds: number }
  | { kind: 'photo'; bytes: number };

export type MediaLimitIssue =
  /** Size is not a whole number of bytes above zero. A bug upstream, not a user error. */
  | { code: 'invalid_size' }
  /** Duration is not a number above zero. */
  | { code: 'invalid_duration' }
  | { code: 'audio_too_long'; seconds: number; maxSeconds: number }
  | { code: 'too_many_photos'; maxPhotos: number }
  /** Bigger than the whole budget. It can never fit, even on an empty agreement. */
  | { code: 'file_too_large'; bytes: number; budgetBytes: number }
  /** Fits on its own, but not next to what is already attached. */
  | { code: 'budget_exceeded'; bytes: number; remainingBytes: number };

export type MediaCheck = { ok: true } | { ok: false; issue: MediaLimitIssue };

export function checkCanAdd(
  existing: readonly MediaItem[],
  candidate: MediaCandidate,
): MediaCheck {
  if (!Number.isSafeInteger(candidate.bytes) || candidate.bytes <= 0) {
    return { ok: false, issue: { code: 'invalid_size' } };
  }

  if (candidate.kind === 'audio') {
    if (!Number.isFinite(candidate.seconds) || candidate.seconds <= 0) {
      return { ok: false, issue: { code: 'invalid_duration' } };
    }
    if (candidate.seconds > MAX_AUDIO_SECONDS) {
      return {
        ok: false,
        issue: {
          code: 'audio_too_long',
          seconds: candidate.seconds,
          maxSeconds: MAX_AUDIO_SECONDS,
        },
      };
    }
  } else if (existing.filter((item) => item.kind === 'photo').length >= MAX_PHOTOS) {
    return { ok: false, issue: { code: 'too_many_photos', maxPhotos: MAX_PHOTOS } };
  }

  if (candidate.bytes > MEDIA_BUDGET_BYTES) {
    return {
      ok: false,
      issue: { code: 'file_too_large', bytes: candidate.bytes, budgetBytes: MEDIA_BUDGET_BYTES },
    };
  }

  const remaining = remainingBudget(existing);
  if (candidate.bytes > remaining) {
    return {
      ok: false,
      issue: {
        code: 'budget_exceeded',
        bytes: candidate.bytes,
        remainingBytes: Math.max(0, remaining),
      },
    };
  }

  return { ok: true };
}

export class MediaLimitError extends Error {
  constructor(readonly issue: MediaLimitIssue) {
    super(`Media rejected: ${issue.code}`);
    this.name = 'MediaLimitError';
  }
}

/** Same check, for callers that prefer an exception. */
export function assertCanAdd(
  existing: readonly MediaItem[],
  candidate: MediaCandidate,
): void {
  const check = checkCanAdd(existing, candidate);
  if (!check.ok) throw new MediaLimitError(check.issue);
}

/** True once a running recording has reached the audio limit and must stop. */
export function shouldStopAudio(elapsedSeconds: number): boolean {
  return elapsedSeconds >= MAX_AUDIO_SECONDS;
}
