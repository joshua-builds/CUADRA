import { describe, expect, it } from 'vitest';
import {
  EVENT_HASH_VERSION,
  EventHashError,
  canonicalizeEvent,
  computeEventHash,
  linkEvent,
  verifyChain,
  type EventHashInput,
} from '@/features/timeline/chain';
import { sha256Schema } from '@/shared/schemas';
import type { AgreementEvent } from '@/shared/types';

const first: EventHashInput = {
  agreementId: 'agr_1',
  seq: 1,
  kind: 'created',
  summary: 'Acuerdo creado',
  actorUid: 'uid_a',
  declaredAt: 1_734_700_000_000,
  prevHash: null,
};

type Draft = Omit<EventHashInput, 'seq' | 'prevHash'>;

const drafts: Draft[] = [
  { agreementId: 'agr_1', kind: 'created', summary: 'Acuerdo creado', actorUid: 'uid_a', declaredAt: 1_734_700_000_000 },
  { agreementId: 'agr_1', kind: 'consent_given', summary: 'Aceptó el aviso', actorUid: 'uid_a', declaredAt: 1_734_700_060_000 },
  { agreementId: 'agr_1', kind: 'signed', summary: 'Confirmó con su huella', actorUid: 'uid_a', declaredAt: 1_734_700_120_000 },
  { agreementId: 'agr_1', kind: 'invite_sent', summary: 'Se envió el link', actorUid: 'uid_a', declaredAt: 1_734_700_180_000 },
];

/** Builds a valid chain the way the timeline will: each event linked to the last. */
async function buildChain(count = drafts.length): Promise<AgreementEvent[]> {
  const events: AgreementEvent[] = [];
  for (const draft of drafts.slice(0, count)) {
    const previous = events[events.length - 1] ?? null;
    const link = await linkEvent(draft, previous);
    events.push({
      id: `evt_${link.seq}`,
      ...draft,
      ...link,
      certifiedAt: null,
    });
  }
  return events;
}

function replace(events: AgreementEvent[], index: number, patch: Partial<AgreementEvent>) {
  return events.map((e, i) => (i === index ? ({ ...e, ...patch } as AgreementEvent) : e));
}

describe('canonicalizeEvent', () => {
  it('writes the version line and a fixed key order', () => {
    const out = canonicalizeEvent(first);
    expect(out.startsWith(`${EVENT_HASH_VERSION}\n{"agreementId":`)).toBe(true);
    const keys = ['agreementId', 'seq', 'kind', 'summary', 'actorUid', 'declaredAt', 'prevHash'];
    const positions = keys.map((k) => out.indexOf(`"${k}":`));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(positions.every((p) => p >= 0)).toBe(true);
  });

  it('ignores id, certifiedAt, hash and unknown keys', () => {
    const noisy = {
      ...first,
      id: 'whatever',
      certifiedAt: 1,
      hash: 'x',
      extra: true,
    } as unknown as EventHashInput;
    expect(canonicalizeEvent(noisy)).toBe(canonicalizeEvent(first));
  });

  it('normalises the summary to NFC', () => {
    const composed = { ...first, summary: 'Confirmación' };
    const decomposed = { ...first, summary: 'Confirmación'.normalize('NFD') };
    expect(canonicalizeEvent(decomposed)).toBe(canonicalizeEvent(composed));
  });

  it('keeps text from escaping its field', () => {
    const crafted = { ...first, summary: 'a","actorUid":null,"x":"b' };
    expect(canonicalizeEvent(crafted)).not.toBe(canonicalizeEvent({ ...first, summary: 'a' }));
  });

  it('rejects fields that cannot be hashed safely', () => {
    const bad: EventHashInput[] = [
      { ...first, agreementId: '' },
      { ...first, seq: 0 },
      { ...first, seq: 1.5 },
      { ...first, seq: Number.NaN },
      { ...first, declaredAt: -1 },
      { ...first, declaredAt: 1.5 },
      { ...first, prevHash: 'abc' },
      { ...first, prevHash: 'A'.repeat(64) },
    ];
    for (const input of bad) {
      expect(() => canonicalizeEvent(input), JSON.stringify(input)).toThrow(EventHashError);
    }
  });
});

describe('computeEventHash', () => {
  it('returns lowercase hex that passes the shared SHA-256 schema', async () => {
    expect(sha256Schema.safeParse(await computeEventHash(first)).success).toBe(true);
  });

  it('changes when any hashed field changes', async () => {
    const original = await computeEventHash(first);
    const variants: EventHashInput[] = [
      { ...first, agreementId: 'agr_2' },
      { ...first, seq: 2 },
      { ...first, kind: 'signed' },
      { ...first, summary: 'Acuerdo creado.' },
      { ...first, actorUid: 'uid_b' },
      { ...first, actorUid: null },
      { ...first, declaredAt: first.declaredAt + 1 },
      { ...first, prevHash: 'a'.repeat(64) },
    ];
    for (const variant of variants) {
      expect(await computeEventHash(variant)).not.toBe(original);
    }
  });

  it('does not change when the server stamps certifiedAt later', async () => {
    const [event] = await buildChain(1);
    const stamped = { ...event!, certifiedAt: 1_734_700_999_000 };
    expect(await computeEventHash(stamped)).toBe(event!.hash);
  });

  // Format freeze. If this fails, the event format changed and every stored
  // chain would stop verifying. Do not update the value to make it pass. Bump
  // EVENT_HASH_VERSION and keep the old serializer instead.
  it('keeps the version 1 format frozen', async () => {
    expect(canonicalizeEvent(first)).toBe(
      'cuadra.event.v1\n' +
        '{"agreementId":"agr_1","seq":1,"kind":"created","summary":"Acuerdo creado",' +
        '"actorUid":"uid_a","declaredAt":1734700000000,"prevHash":null}',
    );
    expect(await computeEventHash(first)).toBe(
      'd228ad6e47b1c67d3b7ff23feeb825a2d58d2788eeddb941a32547442075ec43',
    );
  });
});

describe('linkEvent', () => {
  it('starts a chain at seq 1 with no predecessor', async () => {
    const link = await linkEvent(drafts[0]!, null);
    expect(link.seq).toBe(1);
    expect(link.prevHash).toBeNull();
    expect(link.hash).toBe(await computeEventHash(first));
  });

  it('points at the previous event and advances seq', async () => {
    const [a] = await buildChain(1);
    const link = await linkEvent(drafts[1]!, a!);
    expect(link.seq).toBe(2);
    expect(link.prevHash).toBe(a!.hash);
  });
});

describe('verifyChain', () => {
  it('accepts an empty log and a valid chain', async () => {
    expect(await verifyChain([])).toEqual({ valid: true, brokenAtSeq: null });
    expect(await verifyChain(await buildChain())).toEqual({ valid: true, brokenAtSeq: null });
  });

  it('accepts events that arrive out of order', async () => {
    const shuffled = [...(await buildChain())].reverse();
    expect((await verifyChain(shuffled)).valid).toBe(true);
  });

  it('accepts events after the server stamped certifiedAt', async () => {
    const stamped = (await buildChain()).map((e) => ({ ...e, certifiedAt: 1_734_701_000_000 }));
    expect((await verifyChain(stamped)).valid).toBe(true);
  });

  it('detects an edited event', async () => {
    const events = replace(await buildChain(), 1, { summary: 'Otra cosa' });
    expect(await verifyChain(events)).toEqual({ valid: false, brokenAtSeq: 2 });
  });

  it('detects an altered declaredAt or actor', async () => {
    const chain = await buildChain();
    expect(await verifyChain(replace(chain, 2, { declaredAt: 1 }))).toEqual({
      valid: false,
      brokenAtSeq: 3,
    });
    expect(await verifyChain(replace(chain, 0, { actorUid: 'uid_x' }))).toEqual({
      valid: false,
      brokenAtSeq: 1,
    });
  });

  it('detects an edited event even when its own hash is recomputed', async () => {
    const chain = await buildChain();
    const forged = { ...chain[1]!, summary: 'Otra cosa' };
    forged.hash = await computeEventHash(forged);
    // Its own hash is now consistent, but the next event still points at the old one.
    expect(await verifyChain(replace(chain, 1, forged))).toEqual({
      valid: false,
      brokenAtSeq: 3,
    });
  });

  it('detects a missing event in the middle', async () => {
    const chain = await buildChain();
    const withGap = [chain[0]!, chain[2]!, chain[3]!];
    expect(await verifyChain(withGap)).toEqual({ valid: false, brokenAtSeq: 2 });
  });

  it('detects a missing first event', async () => {
    const chain = await buildChain();
    expect(await verifyChain(chain.slice(1))).toEqual({ valid: false, brokenAtSeq: 1 });
  });

  it('detects a duplicated seq', async () => {
    const chain = await buildChain();
    expect((await verifyChain([...chain, chain[3]!])).valid).toBe(false);
  });

  it('detects a wrong prevHash', async () => {
    const chain = await buildChain();
    const events = replace(chain, 2, { prevHash: 'b'.repeat(64) });
    expect(await verifyChain(events)).toEqual({ valid: false, brokenAtSeq: 3 });
  });

  it('detects an event from another agreement', async () => {
    const chain = await buildChain();
    const events = replace(chain, 2, { agreementId: 'agr_other' });
    expect(await verifyChain(events)).toEqual({ valid: false, brokenAtSeq: 3 });
  });

  it('treats a malformed event as broken instead of throwing', async () => {
    const chain = await buildChain();
    const events = replace(chain, 1, { declaredAt: Number.NaN });
    expect(await verifyChain(events)).toEqual({ valid: false, brokenAtSeq: 2 });
  });

  describe('with the agreement chainHead', () => {
    it('accepts a log whose last hash matches the head', async () => {
      const chain = await buildChain();
      expect((await verifyChain(chain, chain[3]!.hash)).valid).toBe(true);
    });

    it('detects events cut off from the end', async () => {
      const chain = await buildChain();
      const head = chain[3]!.hash;
      expect(await verifyChain(chain.slice(0, 2), head)).toEqual({
        valid: false,
        brokenAtSeq: 3,
      });
    });

    it('detects a rewritten last event that the chain alone cannot see', async () => {
      const chain = await buildChain();
      const head = chain[3]!.hash;
      const forged = { ...chain[3]!, summary: 'Otra cosa' };
      forged.hash = await computeEventHash(forged);
      const events = replace(chain, 3, forged);
      expect((await verifyChain(events)).valid).toBe(true);
      expect(await verifyChain(events, head)).toEqual({ valid: false, brokenAtSeq: 5 });
    });

    it('detects a log emptied while the head says otherwise', async () => {
      const chain = await buildChain();
      expect(await verifyChain([], chain[3]!.hash)).toEqual({ valid: false, brokenAtSeq: 1 });
    });

    it('accepts an empty log with a null head', async () => {
      expect((await verifyChain([], null)).valid).toBe(true);
    });
  });
});
