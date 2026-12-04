import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as agreements from '@/features/agreements';
import { computeContentHash, eventKindFor } from '@/features/agreements';
import {
  resetStore,
  seedAgreements,
  setClock,
  setCurrentUser,
  setLatency,
} from '@/features/store/memory';
import * as timeline from '@/features/timeline';
import { AGREEMENT_TRANSITIONS, canTransition } from '@/shared/transitions';
import type { Agreement, AgreementEvent, AgreementStatus, DraftTerms } from '@/shared/types';

const CREATOR = { uid: 'creator-uid', displayName: 'Rosa Quispe' };
const COUNTERPART = { uid: 'counterpart-uid', displayName: 'Carlos Rojas' };
const STRANGER = { uid: 'stranger-uid', displayName: 'Otra Persona' };

const terms: DraftTerms = {
  what: 'Pintar la fachada de la casa',
  amount: { minorUnits: 125_000, currency: 'PEN' },
  deadline: '2025-12-20',
  includes: ['Pintura'],
  excludes: [],
  place: null,
};
const corrected: DraftTerms = { ...terms, what: 'Pintar la fachada y la reja' };
const openTerms: DraftTerms = { ...terms, amount: null, deadline: null };

const ALL_STATUSES = Object.keys(AGREEMENT_TRANSITIONS) as AgreementStatus[];

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function readLog(agreementId: string): Promise<readonly AgreementEvent[]> {
  return new Promise((resolve) => {
    const stop = timeline.subscribe(agreementId, (events) => {
      stop();
      resolve(events);
    });
  });
}

async function createAgreement(overrides: Partial<{ terms: DraftTerms }> = {}): Promise<Agreement> {
  return agreements.create({
    terms: overrides.terms ?? terms,
    creatorRole: 'provider',
    counterpartName: 'Carlos Rojas',
  });
}

/** The log and the agreement as they are stored right now. */
async function snapshot(id: string) {
  const doc = (await agreements.get(id))!;
  const log = await readLog(id);
  return { doc, log };
}

/** Fails unless the log verifies against the agreement's chainHead. */
async function expectValidChain(id: string) {
  const { doc, log } = await snapshot(id);
  expect(await timeline.verifyChain(log, doc.chainHead)).toEqual({ valid: true, brokenAtSeq: null });
  expect(doc.chainHead).toBe(log.at(-1)?.hash);
}

/** A stored agreement with no events yet. Its hash is real so it passes the schema. */
async function seeded(status: AgreementStatus, extra: Partial<Agreement> = {}): Promise<Agreement> {
  const doc: Agreement = {
    id: `agr_seed_${Math.random().toString(36).slice(2)}`,
    status,
    terms,
    participants: {
      provider: {
        uid: CREATOR.uid,
        role: 'provider',
        displayName: CREATOR.displayName,
        phoneHash: null,
        proofLevel: 'confirmed',
        confirmedAt: null,
      },
      client: {
        uid: null,
        role: 'client',
        displayName: 'Carlos Rojas',
        phoneHash: null,
        proofLevel: 'confirmed',
        confirmedAt: null,
      },
    },
    consentId: null,
    inviteHash: null,
    participantUids: [CREATOR.uid, COUNTERPART.uid],
    contentHash: await computeContentHash(terms),
    chainHead: null,
    declaredAt: 1_700_000_000_000,
    certifiedAt: 1_700_000_000_500,
    createdBy: CREATOR.uid,
    updatedAt: 1_700_000_000_500,
    ...extra,
  };
  seedAgreements([doc]);
  return doc;
}

let tick = 0;

beforeEach(() => {
  resetStore();
  setLatency(0, 0);
  tick = 1_800_000_000_000;
  setClock(() => (tick += 1_000));
  setCurrentUser(CREATOR);
});

afterEach(() => {
  resetStore();
});

describe('signing leaves an event', () => {
  it('records signed after a full creator path, and the chain verifies against chainHead', async () => {
    const doc = await createAgreement();
    await agreements.transition(doc.id, 'draft', 'consented');
    await agreements.transition(doc.id, 'consented', 'recorded');
    await agreements.transition(doc.id, 'recorded', 'in_review');
    const signed = await agreements.transition(doc.id, 'in_review', 'signed');

    const { doc: stored, log } = await snapshot(doc.id);
    expect(stored.status).toBe('signed');
    expect(log.map((e) => e.kind)).toEqual([
      'created',
      'consent_given',
      'recording_added',
      'review_started',
      'signed',
    ]);
    expect(log.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5]);
    expect(signed.chainHead).toBe(log.at(-1)?.hash);
    await expectValidChain(doc.id);
  });

  it('writes the status change and the event as one step', async () => {
    const doc = await createAgreement();
    await agreements.transition(doc.id, 'draft', 'consented');
    const { doc: stored, log } = await snapshot(doc.id);

    expect(log.at(-1)).toMatchObject({ kind: 'consent_given', actorUid: CREATOR.uid });
    expect(stored.chainHead).toBe(log.at(-1)?.hash);
    expect(stored.updatedAt).toBe(log.at(-1)?.certifiedAt);
  });

  it('keeps the device clock and the server clock apart in the event', async () => {
    const doc = await createAgreement();
    await agreements.transition(doc.id, 'draft', 'consented');
    const event = (await readLog(doc.id)).at(-1)!;
    expect(event.certifiedAt).not.toBeNull();
    expect(event.certifiedAt!).toBeGreaterThan(event.declaredAt);
  });

  it('leaves the content hash fixed from the signature on', async () => {
    const doc = await createAgreement();
    await agreements.transition(doc.id, 'draft', 'consented');
    await agreements.transition(doc.id, 'consented', 'recorded');
    await agreements.transition(doc.id, 'recorded', 'in_review');
    const signed = await agreements.transition(doc.id, 'in_review', 'signed');
    const invited = await agreements.transition(doc.id, 'signed', 'invited');

    expect(invited.contentHash).toBe(doc.contentHash);
    expect(signed.contentHash).toBe(doc.contentHash);
    await expectValidChain(doc.id);
  });
});

describe('correcting terms leaves an event', () => {
  it('records terms_corrected and the chain verifies against chainHead', async () => {
    const doc = await createAgreement();
    const updated = await agreements.updateTerms(doc.id, corrected);

    const { log } = await snapshot(doc.id);
    expect(log.map((e) => e.kind)).toEqual(['created', 'terms_corrected']);
    expect(log[1]).toMatchObject({ seq: 2, actorUid: CREATOR.uid, prevHash: log[0]?.hash });
    expect(updated.chainHead).toBe(log[1]?.hash);
    expect(updated.contentHash).toBe(await computeContentHash(corrected));
    await expectValidChain(doc.id);
  });

  it('records one event per correction, in order', async () => {
    const doc = await createAgreement();
    await agreements.updateTerms(doc.id, corrected);
    await agreements.updateTerms(doc.id, { ...corrected, place: 'Los Olivos' });
    const { log } = await snapshot(doc.id);
    expect(log.map((e) => e.kind)).toEqual(['created', 'terms_corrected', 'terms_corrected']);
    await expectValidChain(doc.id);
  });

  it('gives a valid chain after correcting and then signing', async () => {
    const doc = await createAgreement();
    await agreements.transition(doc.id, 'draft', 'consented');
    await agreements.transition(doc.id, 'consented', 'recorded');
    await agreements.transition(doc.id, 'recorded', 'in_review');
    const edited = await agreements.updateTerms(doc.id, corrected);
    const signed = await agreements.transition(doc.id, 'in_review', 'signed');

    const { log } = await snapshot(doc.id);
    expect(log.map((e) => e.kind)).toEqual([
      'created',
      'consent_given',
      'recording_added',
      'review_started',
      'terms_corrected',
      'signed',
    ]);
    expect(signed.contentHash).toBe(edited.contentHash);
    await expectValidChain(doc.id);
  });

  it('shows what was tampered with when someone edits a recorded event', async () => {
    const doc = await createAgreement();
    await agreements.updateTerms(doc.id, corrected);
    const { doc: stored, log } = await snapshot(doc.id);
    const altered = log.map((e) => (e.seq === 2 ? { ...e, summary: 'Otra cosa' } : e));
    expect(await timeline.verifyChain(altered, stored.chainHead)).toEqual({
      valid: false,
      brokenAtSeq: 2,
    });
  });
});

describe('each status change records its own kind', () => {
  // Every move AGREEMENT_TRANSITIONS allows, with the event it must leave.
  const expected: [AgreementStatus, AgreementStatus, AgreementEvent['kind']][] = [
    ['draft', 'consented', 'consent_given'],
    ['draft', 'cancelled', 'cancelled'],
    ['consented', 'recorded', 'recording_added'],
    ['consented', 'cancelled', 'cancelled'],
    ['recorded', 'in_review', 'review_started'],
    ['recorded', 'cancelled', 'cancelled'],
    ['in_review', 'recorded', 'recording_restarted'],
    ['in_review', 'signed', 'signed'],
    ['in_review', 'cancelled', 'cancelled'],
    ['signed', 'invited', 'invite_sent'],
    ['signed', 'cancelled', 'cancelled'],
    ['invited', 'active', 'counterpart_confirmed'],
    ['invited', 'declined', 'counterpart_declined'],
    ['invited', 'expired', 'invite_expired'],
    ['invited', 'cancelled', 'cancelled'],
    ['active', 'completed', 'completed'],
    ['active', 'disputed', 'disputed'],
    ['disputed', 'active', 'dispute_resolved'],
    ['disputed', 'completed', 'dispute_resolved'],
    ['disputed', 'cancelled', 'cancelled'],
    ['completed', 'disputed', 'disputed'],
    ['expired', 'invited', 'invite_sent'],
    ['expired', 'cancelled', 'cancelled'],
  ];

  it('lists every move the state machine allows, and no other', () => {
    const allowed: string[] = [];
    for (const from of ALL_STATUSES) {
      for (const to of ALL_STATUSES) if (canTransition(from, to)) allowed.push(`${from} -> ${to}`);
    }
    expect(expected.map(([from, to]) => `${from} -> ${to}`).sort()).toEqual(allowed.sort());
  });

  it('gives every allowed move an event, and no event to a move that is not allowed', () => {
    for (const from of ALL_STATUSES) {
      for (const to of ALL_STATUSES) {
        const kind = eventKindFor(from, to);
        if (canTransition(from, to)) expect(kind, `${from} -> ${to}`).not.toBeNull();
        else expect(kind, `${from} -> ${to}`).toBeNull();
      }
    }
  });

  it('records the expected kind for every move, with a valid chain', async () => {
    for (const [from, to, kind] of expected) {
      const doc = await seeded(from);
      await agreements.transition(doc.id, from, to);
      const { doc: stored, log } = await snapshot(doc.id);
      expect(log.map((e) => e.kind), `${from} -> ${to}`).toEqual([kind]);
      expect(stored.status, `${from} -> ${to}`).toBe(to);
      expect(stored.chainHead, `${from} -> ${to}`).toBe(log[0]?.hash);
      await expectValidChain(doc.id);
    }
  });

  it('agrees with eventKindFor', () => {
    for (const [from, to, kind] of expected) expect(eventKindFor(from, to)).toBe(kind);
  });

  it('writes a readable line in Spanish and avoids the words the product bans', async () => {
    const seen = new Set<string>();
    for (const [from, to] of expected) {
      const doc = await seeded(from);
      await agreements.transition(doc.id, from, to);
      seen.add((await readLog(doc.id))[0]!.summary);
    }
    for (const summary of seen) {
      expect(summary).toMatch(/[.]$/);
      expect(summary).not.toMatch(/contrato|firma|firmad|validez|cláusula|hash|blockchain/i);
    }
  });

  it('keeps the two ways out of a dispute apart in the text, under one kind', async () => {
    const back = await seeded('disputed');
    await agreements.transition(back.id, 'disputed', 'active');
    const done = await seeded('disputed');
    await agreements.transition(done.id, 'disputed', 'completed');
    const [a, b] = [(await readLog(back.id))[0]!, (await readLog(done.id))[0]!];
    expect([a.kind, b.kind]).toEqual(['dispute_resolved', 'dispute_resolved']);
    expect(a.summary).not.toBe(b.summary);
  });

  it('records the actor who made the change', async () => {
    const doc = await seeded('invited');
    setCurrentUser(COUNTERPART);
    await agreements.transition(doc.id, 'invited', 'declined');
    const { log } = await snapshot(doc.id);
    expect(log[0]).toMatchObject({ kind: 'counterpart_declined', actorUid: COUNTERPART.uid });
    await expectValidChain(doc.id);
  });

  it('records cancelling on a real agreement, after its created event', async () => {
    const doc = await createAgreement();
    await agreements.transition(doc.id, 'draft', 'cancelled');
    const { doc: stored, log } = await snapshot(doc.id);
    expect(stored.status).toBe('cancelled');
    expect(log.map((e) => e.kind)).toEqual(['created', 'cancelled']);
    await expectValidChain(doc.id);
  });

  it('records the whole lifecycle in order, and the chain verifies against chainHead', async () => {
    const doc = await createAgreement();
    const path: AgreementStatus[] = [
      'draft', 'consented', 'recorded', 'in_review', 'recorded', 'in_review', 'signed',
      'invited', 'expired', 'invited', 'active', 'disputed', 'active', 'completed', 'disputed',
      'completed',
    ];
    for (let i = 0; i < path.length - 1; i += 1) {
      await agreements.transition(doc.id, path[i]!, path[i + 1]!);
    }
    const { doc: stored, log } = await snapshot(doc.id);
    expect(stored.status).toBe('completed');
    expect(log.map((e) => e.kind)).toEqual([
      'created',
      'consent_given',
      'recording_added',
      'review_started',
      'recording_restarted',
      'review_started',
      'signed',
      'invite_sent',
      'invite_expired',
      'invite_sent',
      'counterpart_confirmed',
      'disputed',
      'dispute_resolved',
      'completed',
      'disputed',
      'dispute_resolved',
    ]);
    expect(stored.contentHash).toBe(doc.contentHash);
    await expectValidChain(doc.id);
  });
});

describe('a rejected change records nothing', () => {
  /** Runs `attempt`, expects it to fail, and checks status, hash, head and log did not move. */
  async function expectNothingRecorded(doc: Agreement, attempt: () => Promise<unknown>) {
    const before = await snapshot(doc.id);
    await expect(attempt()).rejects.toBeInstanceOf(Error);
    const after = await snapshot(doc.id);
    expect(after.log).toEqual(before.log);
    expect(after.doc).toEqual(before.doc);
  }

  it('on a move the state machine does not allow', async () => {
    const doc = await createAgreement();
    await expectNothingRecorded(doc, () => agreements.transition(doc.id, 'draft', 'active'));
  });

  it('on a move made from an outdated status', async () => {
    const doc = await createAgreement();
    await agreements.transition(doc.id, 'draft', 'consented');
    const current = (await agreements.get(doc.id))!;
    await expectNothingRecorded(current, () => agreements.transition(doc.id, 'draft', 'consented'));
  });

  it('on signing with the amount and the deadline missing', async () => {
    const doc = await createAgreement({ terms: openTerms });
    for (const step of [
      ['draft', 'consented'],
      ['consented', 'recorded'],
      ['recorded', 'in_review'],
    ] as const) {
      await agreements.transition(doc.id, step[0], step[1]);
    }
    const current = (await agreements.get(doc.id))!;
    await expectNothingRecorded(current, () => agreements.transition(doc.id, 'in_review', 'signed'));
    expect((await agreements.get(doc.id))?.status).toBe('in_review');
  });

  it('on an agreement the caller does not take part in', async () => {
    const doc = await createAgreement();
    const before = await snapshot(doc.id);
    setCurrentUser(STRANGER);
    await expect(agreements.transition(doc.id, 'draft', 'consented')).rejects.toBeInstanceOf(Error);
    await expect(agreements.updateTerms(doc.id, corrected)).rejects.toBeInstanceOf(Error);
    setCurrentUser(CREATOR);
    expect(await snapshot(doc.id)).toEqual(before);
  });

  it('on editing terms that fail validation', async () => {
    const doc = await createAgreement();
    await expectNothingRecorded(doc, () =>
      agreements.updateTerms(doc.id, { ...terms, what: 'ab' }),
    );
  });

  it('on editing terms once they are frozen', async () => {
    for (const status of ['signed', 'invited', 'active', 'declined', 'cancelled'] as const) {
      const doc = await seeded(status);
      await expectNothingRecorded(doc, () => agreements.updateTerms(doc.id, corrected));
    }
  });

  it('on editing terms as the counterpart', async () => {
    const doc = await seeded('in_review');
    setCurrentUser(COUNTERPART);
    await expectNothingRecorded(doc, () => agreements.updateTerms(doc.id, corrected));
  });

  it('on an agreement whose chainHead does not match its log', async () => {
    const doc = await seeded('draft', { chainHead: 'a'.repeat(64) });
    await expectNothingRecorded(doc, () => agreements.transition(doc.id, 'draft', 'consented'));
    await expectNothingRecorded(doc, () => agreements.updateTerms(doc.id, corrected));
    await expect(agreements.transition(doc.id, 'draft', 'consented')).rejects.toBeInstanceOf(
      timeline.ChainInconsistentError,
    );
  });

  it('on an id that does not exist', async () => {
    await expect(agreements.updateTerms('agr_nope', corrected)).rejects.toBeInstanceOf(
      agreements.AgreementNotFoundError,
    );
    await expect(agreements.transition('agr_nope', 'draft', 'consented')).rejects.toBeInstanceOf(
      agreements.AgreementNotFoundError,
    );
  });
});

describe('writers at the same time', () => {
  it('keeps one valid chain when a status change and a timeline note race', async () => {
    const doc = await createAgreement();
    await Promise.all([
      agreements.transition(doc.id, 'draft', 'consented'),
      timeline.append({
        agreementId: doc.id,
        kind: 'note_added',
        summary: 'Una aclaración.',
        actorUid: CREATOR.uid,
        declaredAt: 1_800_000_000_000,
      }),
    ]);
    const { log } = await snapshot(doc.id);
    expect(log.map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(log.map((e) => e.kind).sort()).toEqual(['consent_given', 'created', 'note_added']);
    await expectValidChain(doc.id);
  });

  it('keeps one valid chain when two corrections race, and the last stored terms match the hash', async () => {
    const doc = await createAgreement();
    await Promise.all([
      agreements.updateTerms(doc.id, corrected),
      agreements.updateTerms(doc.id, { ...terms, what: 'Pintar solo el frente' }),
    ]);
    const { doc: stored, log } = await snapshot(doc.id);
    expect(log.map((e) => e.kind)).toEqual(['created', 'terms_corrected', 'terms_corrected']);
    expect(stored.contentHash).toBe(await computeContentHash(stored.terms));
    await expectValidChain(doc.id);
  });

  it('lets only one of two identical status changes through, and records it once', async () => {
    const doc = await createAgreement();
    const results = await Promise.allSettled([
      agreements.transition(doc.id, 'draft', 'consented'),
      agreements.transition(doc.id, 'draft', 'consented'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const { log } = await snapshot(doc.id);
    expect(log.map((e) => e.kind)).toEqual(['created', 'consent_given']);
    await expectValidChain(doc.id);
  });

  it('never leaves a correction after the signature, whichever lands first', async () => {
    const doc = await seeded('in_review');
    await Promise.allSettled([
      agreements.updateTerms(doc.id, corrected),
      agreements.transition(doc.id, 'in_review', 'signed'),
    ]);

    const { doc: stored, log } = await snapshot(doc.id);
    expect(stored.status).toBe('signed');
    // What was signed is what is stored: the hash always matches the final terms.
    expect(stored.contentHash).toBe(await computeContentHash(stored.terms));
    const signedAt = log.findIndex((e) => e.kind === 'signed');
    expect(signedAt).toBeGreaterThanOrEqual(0);
    expect(log.slice(signedAt + 1).some((e) => e.kind === 'terms_corrected')).toBe(false);
    await expectValidChain(doc.id);
  });
});

describe('subscribers see the change and its event together', () => {
  it('delivers the new status to the Home list and the new event to the timeline', async () => {
    const doc = await createAgreement();
    const statuses: AgreementStatus[] = [];
    const kinds: string[][] = [];
    const stopMine = agreements.subscribeToMine(CREATOR.uid, (list) => {
      statuses.push(list[0]!.status);
    });
    const stopLog = timeline.subscribe(doc.id, (events) => kinds.push(events.map((e) => e.kind)));
    await flush();
    await agreements.transition(doc.id, 'draft', 'consented');
    await flush();
    stopMine();
    stopLog();

    expect(statuses.at(-1)).toBe('consented');
    expect(kinds.at(-1)).toEqual(['created', 'consent_given']);
  });
});
