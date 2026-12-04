import { describe, expect, it } from 'vitest';
import {
  MAX_AUDIO_SECONDS,
  MAX_PHOTOS,
  MEDIA_BUDGET_BYTES,
  remainingBudget,
  type MediaItem,
} from '@/features/recording';
import {
  MediaLimitError,
  assertCanAdd,
  checkCanAdd,
  shouldStopAudio,
  type MediaCandidate,
  type MediaCheck,
} from '@/features/recording/limits';

let counter = 0;
const item = (kind: MediaItem['kind'], bytes: number): MediaItem => {
  counter += 1;
  return { id: `m${counter}`, kind, bytes, localUrl: `blob:${counter}`, storagePath: null, sha256: 'a'.repeat(64) };
};
const photo = (bytes: number): MediaCandidate => ({ kind: 'photo', bytes });
const audio = (bytes: number, seconds: number): MediaCandidate => ({ kind: 'audio', bytes, seconds });

function issueCode(check: MediaCheck): string | null {
  return check.ok ? null : check.issue.code;
}

describe('the published limits', () => {
  it('match the product rules', () => {
    expect(MAX_AUDIO_SECONDS).toBe(120);
    expect(MAX_PHOTOS).toBe(3);
    expect(MEDIA_BUDGET_BYTES).toBe(1_500_000);
  });
});

describe('checkCanAdd: audio', () => {
  it('accepts audio up to the limit, inclusive', () => {
    expect(checkCanAdd([], audio(300_000, 1)).ok).toBe(true);
    expect(checkCanAdd([], audio(300_000, MAX_AUDIO_SECONDS)).ok).toBe(true);
  });

  it('rejects audio over the limit and reports it', () => {
    expect(checkCanAdd([], audio(300_000, 120.1))).toEqual({
      ok: false,
      issue: { code: 'audio_too_long', seconds: 120.1, maxSeconds: 120 },
    });
  });

  it('rejects a duration that is not a positive number', () => {
    for (const seconds of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(issueCode(checkCanAdd([], audio(1_000, seconds))), String(seconds)).toBe(
        'invalid_duration',
      );
    }
  });

  it('does not count audio against the photo limit', () => {
    const photos = [item('photo', 100), item('photo', 100), item('photo', 100)];
    expect(checkCanAdd(photos, audio(1_000, 30)).ok).toBe(true);
  });
});

describe('checkCanAdd: photos', () => {
  it('accepts photos up to the limit', () => {
    const two = [item('photo', 100), item('photo', 100)];
    expect(checkCanAdd(two, photo(100)).ok).toBe(true);
  });

  it('rejects a fourth photo', () => {
    const three = [item('photo', 100), item('photo', 100), item('photo', 100)];
    expect(checkCanAdd(three, photo(100))).toEqual({
      ok: false,
      issue: { code: 'too_many_photos', maxPhotos: 3 },
    });
  });

  it('does not count audio as a photo', () => {
    const items = [item('audio', 100), item('photo', 100), item('photo', 100)];
    expect(checkCanAdd(items, photo(100)).ok).toBe(true);
  });
});

describe('checkCanAdd: the byte budget', () => {
  it('accepts exactly the remaining budget', () => {
    const existing = [item('audio', 1_000_000)];
    expect(checkCanAdd(existing, photo(500_000)).ok).toBe(true);
  });

  it('rejects one byte over, and says how much room is left', () => {
    const existing = [item('audio', 1_000_000)];
    expect(checkCanAdd(existing, photo(500_001))).toEqual({
      ok: false,
      issue: { code: 'budget_exceeded', bytes: 500_001, remainingBytes: 500_000 },
    });
  });

  it('accepts a file that fills the whole budget on an empty agreement', () => {
    expect(checkCanAdd([], audio(MEDIA_BUDGET_BYTES, 60)).ok).toBe(true);
  });

  it('rejects a file bigger than the whole budget as too large, not as a full budget', () => {
    expect(checkCanAdd([], photo(10_000_000))).toEqual({
      ok: false,
      issue: { code: 'file_too_large', bytes: 10_000_000, budgetBytes: MEDIA_BUDGET_BYTES },
    });
  });

  it('reports no room left when the budget is already used up', () => {
    const existing = [item('audio', MEDIA_BUDGET_BYTES)];
    expect(checkCanAdd(existing, photo(1))).toEqual({
      ok: false,
      issue: { code: 'budget_exceeded', bytes: 1, remainingBytes: 0 },
    });
  });

  it('never reports negative room when stored items already exceed the budget', () => {
    const existing = [item('audio', MEDIA_BUDGET_BYTES + 500)];
    expect(checkCanAdd(existing, photo(1))).toMatchObject({
      issue: { code: 'budget_exceeded', remainingBytes: 0 },
    });
  });

  it('agrees with remainingBudget', () => {
    const existing = [item('audio', 700_000), item('photo', 200_000)];
    const room = remainingBudget(existing);
    expect(checkCanAdd(existing, photo(room)).ok).toBe(true);
    expect(checkCanAdd(existing, photo(room + 1)).ok).toBe(false);
  });
});

describe('checkCanAdd: bad sizes', () => {
  it('rejects sizes that are not a whole number of bytes above zero', () => {
    for (const bytes of [0, -1, 10.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(issueCode(checkCanAdd([], photo(bytes))), String(bytes)).toBe('invalid_size');
    }
  });
});

describe('assertCanAdd', () => {
  it('returns quietly when the item fits', () => {
    expect(() => assertCanAdd([], photo(1_000))).not.toThrow();
  });

  it('throws MediaLimitError carrying the issue', () => {
    try {
      assertCanAdd([], photo(10_000_000));
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(MediaLimitError);
      expect((error as MediaLimitError).issue.code).toBe('file_too_large');
    }
  });
});

describe('shouldStopAudio', () => {
  it('asks to stop at the limit and after it, not before', () => {
    expect(shouldStopAudio(0)).toBe(false);
    expect(shouldStopAudio(119.9)).toBe(false);
    expect(shouldStopAudio(120)).toBe(true);
    expect(shouldStopAudio(130)).toBe(true);
  });
});
