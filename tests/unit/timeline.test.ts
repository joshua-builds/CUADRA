import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as agreements from '@/features/agreements';
import {
  AccessDeniedError,
  AgreementNotFoundError,
  InvalidAgreementInputError,
} from '@/features/agreements';
import {
  NotSignedInError,
  resetStore,
  seedAgreements,
  setClock,
  setCurrentUser,
  setLatency,
} from '@/features/store/memory';
import * as timeline from '@/features/timeline';
import { computeEventHash } from '@/features/timeline/chain';
import { sha256Schema } from '@/shared/schemas';
import type { Agreement, AgreementEvent, DraftTerms } from '@/shared/types';

const CREATOR = { uid: 'creator-uid', displayName: 'Rosa Quispe' };
const COUNTERPART = { uid: 'counterpart-uid', displayName: 'Carlos Rojas' };
const STRANGER = { uid: 'stranger-uid', displayName: 'Otra Persona' };

const terms: DraftTerms = {
  what: 'Pintar la fachada de la casa',
  amount: { minorUnits: 125_000, currency: 'PEN' },
  deadline: '2025-12-20',
  includes: [],
  excludes: [],
  place: null,
};

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function createAgreement(): Promise<Agreement> {
  return agreements.create({ terms, creatorRole: 'provider', counterpartName: 'Carlos Rojas' });
}

/** The log as a screen would receive it. */
function readLog(agreementId: string): Promise<readonly AgreementEvent[]> {
  return new Promise((resolve) => {
    const stop = timeline.subscribe(agreementId, (events) => {
      stop();
      resolve(events);
    });
  });
}

function note(agreementId: string, summary: string, overrides: Partial<AgreementEvent> = {}) {
  return {
    agreementId,
    kind: 'note_added' as const,
    summary,
    actorUid: CREATOR.uid,
    declaredAt: 1_800_000_000_000,
    ...overrides,
  };
}

/** Makes the counterpart a participant, as the confirmation step will. */
function addCounterpartTo(doc: Agreement): void {
  seedAgreements([{ ...doc, participantUids: [CREATOR.uid, COUNTERPART.uid] }]);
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

describe('create starts the chain', () => {
  it('records the created event as seq 1 with no predecessor', async () => {
    const doc = await createAgreement();
    const log = await readLog(doc.id);

    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      agreementId: doc.id,
      seq: 1,
      kind: 'created',
      actorUid: CREATOR.uid,
      prevHash: null,
      declaredAt: doc.declaredAt,
      certifiedAt: doc.certifiedAt,
    });
    expect(sha256Schema.safeParse(log[0]?.hash).success).toBe(true);
  });

  it('points the agreement chainHead at the created event', async () => {
    const doc = await createAgreement();
    const log = await readLog(doc.id);
    expect(doc.chainHead).toBe(log[0]?.hash);
    expect((await agreements.get(doc.id))?.chainHead).toBe(log[0]?.hash);
  });

  it('writes a readable line in Spanish for the created event', async () => {
    const doc = await createAgreement();
    expect((await readLog(doc.id))[0]?.summary).toBe('Se creó el acuerdo.');
  });

  it('gives a chain that verifies, checked against chainHead', async () => {
    const doc = await createAgreement();
    const log = await readLog(doc.id);
    expect(await timeline.verifyChain(log, doc.chainHead)).toEqual({
      valid: true,
      brokenAtSeq: null,
    });
  });

  it('keeps each agreement on its own chain', async () => {
    const a = await createAgreement();
    const b = await createAgreement();
    const logA = await readLog(a.id);
    const logB = await readLog(b.id);
    expect(logA[0]?.hash).not.toBe(logB[0]?.hash);
    expect(logB[0]?.seq).toBe(1);
  });

  it('writes no event when create is rejected', async () => {
    await agreements
      .create({ terms: { ...terms, what: 'ab' }, creatorRole: 'provider', counterpartName: 'X' })
      .catch(() => undefined);
    const lists: number[] = [];
    const stop = agreements.subscribeToMine(CREATOR.uid, (list) => lists.push(list.length));
    await flush();
    stop();
    expect(lists).toEqual([0]);
  });
});

describe('append', () => {
  it('adds the next event on top of the head', async () => {
    const doc = await createAgreement();
    const first = (await readLog(doc.id))[0]!;
    const added = await timeline.append(note(doc.id, 'Se anotó una aclaración.'));

    expect(added.seq).toBe(2);
    expect(added.prevHash).toBe(first.hash);
    expect(added.id).toBe('evt_2');
    expect(added.certifiedAt).not.toBeNull();
    expect(added.hash).toBe(await computeEventHash(added));
  });

  it('moves the agreement chainHead and updatedAt forward', async () => {
    const doc = await createAgreement();
    const added = await timeline.append(note(doc.id, 'Se anotó una aclaración.'));
    const after = await agreements.get(doc.id);

    expect(after?.chainHead).toBe(added.hash);
    expect(after?.updatedAt).toBeGreaterThan(doc.updatedAt);
    expect(after?.contentHash).toBe(doc.contentHash);
    expect(after?.status).toBe('draft');
  });

  it('builds a long chain that still verifies against chainHead', async () => {
    const doc = await createAgreement();
    for (let i = 0; i < 6; i += 1) {
      await timeline.append(note(doc.id, `Aclaración ${i}`));
    }
    const log = await readLog(doc.id);
    const head = (await agreements.get(doc.id))?.chainHead;

    expect(log.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(await timeline.verifyChain(log, head)).toEqual({ valid: true, brokenAtSeq: null });
  });

  it('keeps one chain when two writers append at the same time', async () => {
    const doc = await createAgreement();
    const results = await Promise.all([
      timeline.append(note(doc.id, 'Primera')),
      timeline.append(note(doc.id, 'Segunda')),
      timeline.append(note(doc.id, 'Tercera')),
    ]);

    expect(results.map((e) => e.seq).sort()).toEqual([2, 3, 4]);
    const log = await readLog(doc.id);
    const head = (await agreements.get(doc.id))?.chainHead;
    expect(log.map((e) => e.seq)).toEqual([1, 2, 3, 4]);
    expect(await timeline.verifyChain(log, head)).toEqual({ valid: true, brokenAtSeq: null });
  });

  it('lets the counterpart append once they take part', async () => {
    const doc = await createAgreement();
    addCounterpartTo(doc);
    setCurrentUser(COUNTERPART);
    const added = await timeline.append(
      note(doc.id, 'Confirmó el acuerdo.', {
        kind: 'counterpart_confirmed',
        actorUid: COUNTERPART.uid,
      }),
    );
    expect(added.actorUid).toBe(COUNTERPART.uid);
    expect(added.seq).toBe(2);
  });

  it('accepts every kind of event there is, and the chain still verifies', async () => {
    // Typed as a full record: adding a kind to AgreementEvent without listing it here
    // is a compile error, so a new kind cannot skip this test.
    const everyKind: Record<AgreementEvent['kind'], true> = {
      created: true,
      consent_given: true,
      recording_added: true,
      terms_corrected: true,
      signed: true,
      invite_sent: true,
      counterpart_confirmed: true,
      counterpart_declined: true,
      stage_delivered: true,
      stage_paid: true,
      disputed: true,
      note_added: true,
      cancelled: true,
      completed: true,
      invite_expired: true,
      review_started: true,
      recording_restarted: true,
      dispute_resolved: true,
      stages_planned: true,
      stage_started: true,
      stage_disputed: true,
      stage_dispute_resolved: true,
      stage_fix_requested: true,
    };
    const doc = await createAgreement();
    const kinds = Object.keys(everyKind) as AgreementEvent['kind'][];
    for (const kind of kinds) {
      const added = await timeline.append(note(doc.id, `Evento ${kind}.`, { kind }));
      expect(added.kind).toBe(kind);
    }
    const log = await readLog(doc.id);
    const head = (await agreements.get(doc.id))?.chainHead;
    expect(log).toHaveLength(kinds.length + 1);
    expect(await timeline.verifyChain(log, head)).toEqual({ valid: true, brokenAtSeq: null });
  });

  it('accepts an event with no actor', async () => {
    const doc = await createAgreement();
    const added = await timeline.append(note(doc.id, 'El link venció.', { actorUid: null }));
    expect(added.actorUid).toBeNull();
  });

  it('ignores fields the caller should not set', async () => {
    const doc = await createAgreement();
    const sneaky = {
      ...note(doc.id, 'Intento'),
      seq: 99,
      hash: 'f'.repeat(64),
      prevHash: 'e'.repeat(64),
      certifiedAt: 1,
      id: 'evt_99',
    } as unknown as Parameters<typeof timeline.append>[0];
    const added = await timeline.append(sneaky);
    expect(added.seq).toBe(2);
    expect(added.id).toBe('evt_2');
    expect(added.hash).not.toBe('f'.repeat(64));
    expect(added.certifiedAt).not.toBe(1);
  });

  describe('rejections', () => {
    it('rejects an unknown kind, a blank or oversized summary, and a bad clock', async () => {
      const doc = await createAgreement();
      const bad = [
        { ...note(doc.id, 'x'), kind: 'invented' },
        note(doc.id, '   '),
        note(doc.id, ''),
        note(doc.id, 'a'.repeat(501)),
        note(doc.id, 'x', { declaredAt: -1 }),
        note(doc.id, 'x', { declaredAt: 1.5 }),
        note('', 'x'),
      ] as unknown as Parameters<typeof timeline.append>[0][];
      for (const input of bad) {
        await expect(timeline.append(input), JSON.stringify(input)).rejects.toBeInstanceOf(
          InvalidAgreementInputError,
        );
      }
      expect(await readLog(doc.id)).toHaveLength(1);
    });

    it('names the fields that failed', async () => {
      const doc = await createAgreement();
      await expect(timeline.append(note(doc.id, '   '))).rejects.toMatchObject({
        paths: ['summary'],
      });
    });

    it('refuses an event written in someone else’s name', async () => {
      const doc = await createAgreement();
      await expect(
        timeline.append(note(doc.id, 'Hecho por otro', { actorUid: COUNTERPART.uid })),
      ).rejects.toBeInstanceOf(AccessDeniedError);
      expect(await readLog(doc.id)).toHaveLength(1);
    });

    it('rejects an agreement that does not exist', async () => {
      await expect(timeline.append(note('agr_nope', 'x'))).rejects.toBeInstanceOf(
        AgreementNotFoundError,
      );
    });

    it('treats a stranger as if the agreement did not exist', async () => {
      const doc = await createAgreement();
      setCurrentUser(STRANGER);
      await expect(
        timeline.append(note(doc.id, 'x', { actorUid: STRANGER.uid })),
      ).rejects.toBeInstanceOf(AgreementNotFoundError);
      setCurrentUser(CREATOR);
      expect(await readLog(doc.id)).toHaveLength(1);
    });

    it('needs a signed-in user', async () => {
      setCurrentUser(null);
      await expect(timeline.append(note('x', 'x'))).rejects.toBeInstanceOf(NotSignedInError);
    });

    it('reports a head that does not match the log instead of extending it', async () => {
      const doc = await createAgreement();
      // A stored agreement whose head points at an event that is not in the log.
      seedAgreements([{ ...doc, chainHead: 'a'.repeat(64) }]);
      await expect(timeline.append(note(doc.id, 'x'))).rejects.toBeInstanceOf(
        timeline.ChainInconsistentError,
      );
    });
  });
});

describe('subscribe', () => {
  it('delivers the log oldest first, then again after each append', async () => {
    const doc = await createAgreement();
    const lists: number[][] = [];
    const stop = timeline.subscribe(doc.id, (events) => lists.push(events.map((e) => e.seq)));
    await flush();
    await timeline.append(note(doc.id, 'Una'));
    await flush();
    await timeline.append(note(doc.id, 'Dos'));
    await flush();
    stop();
    expect(lists).toEqual([[1], [1, 2], [1, 2, 3]]);
  });

  it('does not wake up for another agreement', async () => {
    const mine = await createAgreement();
    const other = await createAgreement();
    const lists: number[] = [];
    const stop = timeline.subscribe(mine.id, (events) => lists.push(events.length));
    await flush();
    await timeline.append(note(other.id, 'En otro acuerdo'));
    await flush();
    stop();
    expect(lists).toEqual([1]);
  });

  it('stops delivering after unsubscribe', async () => {
    const doc = await createAgreement();
    const lists: number[] = [];
    const stop = timeline.subscribe(doc.id, (events) => lists.push(events.length));
    await flush();
    stop();
    await timeline.append(note(doc.id, 'Tarde'));
    await flush();
    expect(lists).toEqual([1]);
  });

  it('delivers nothing when stopped before the first list', async () => {
    const doc = await createAgreement();
    const lists: number[] = [];
    const stop = timeline.subscribe(doc.id, (events) => lists.push(events.length));
    stop();
    await flush();
    expect(lists).toEqual([]);
  });

  it('refuses an unknown agreement and a stranger', async () => {
    const doc = await createAgreement();
    expect(() => timeline.subscribe('agr_nope', () => undefined)).toThrow(AgreementNotFoundError);
    setCurrentUser(STRANGER);
    expect(() => timeline.subscribe(doc.id, () => undefined)).toThrow(AgreementNotFoundError);
  });

  it('needs a signed-in user', () => {
    setCurrentUser(null);
    expect(() => timeline.subscribe('x', () => undefined)).toThrow(NotSignedInError);
  });

  it('hands out copies, not the stored events', async () => {
    const doc = await createAgreement();
    const first = await readLog(doc.id);
    (first[0] as { summary: string }).summary = 'Cambiado desde afuera';
    expect((await readLog(doc.id))[0]?.summary).toBe('Se creó el acuerdo.');
  });
});

describe('tampering is detected', () => {
  async function chainOfFour() {
    const doc = await createAgreement();
    await timeline.append(note(doc.id, 'Segunda línea'));
    await timeline.append(note(doc.id, 'Tercera línea'));
    await timeline.append(note(doc.id, 'Cuarta línea'));
    const head = (await agreements.get(doc.id))!.chainHead;
    const log = (await readLog(doc.id)).map((e) => ({ ...e }));
    return { head, log };
  }

  it('starts from a chain that is valid', async () => {
    const { head, log } = await chainOfFour();
    expect(await timeline.verifyChain(log, head)).toEqual({ valid: true, brokenAtSeq: null });
  });

  it('detects an event whose text was altered', async () => {
    const { head, log } = await chainOfFour();
    log[1] = { ...log[1]!, summary: 'Otra cosa distinta' };
    expect(await timeline.verifyChain(log, head)).toEqual({ valid: false, brokenAtSeq: 2 });
  });

  it('detects an altered date', async () => {
    const { head, log } = await chainOfFour();
    log[2] = { ...log[2]!, declaredAt: 1 };
    expect(await timeline.verifyChain(log, head)).toEqual({ valid: false, brokenAtSeq: 3 });
  });

  it('detects an event that was removed from the middle', async () => {
    const { head, log } = await chainOfFour();
    const withGap = [log[0]!, log[2]!, log[3]!];
    expect(await timeline.verifyChain(withGap, head)).toEqual({ valid: false, brokenAtSeq: 2 });
  });

  it('detects events cut off from the end, using chainHead', async () => {
    const { head, log } = await chainOfFour();
    expect(await timeline.verifyChain(log.slice(0, 3), head)).toEqual({
      valid: false,
      brokenAtSeq: 4,
    });
  });

  it('detects a rewritten last event even when its own hash was recomputed', async () => {
    const { head, log } = await chainOfFour();
    const forged = { ...log[3]!, summary: 'Reescrita' };
    forged.hash = await computeEventHash(forged);
    const events = [log[0]!, log[1]!, log[2]!, forged];

    // The chain alone looks fine. Only the agreement's chainHead exposes it.
    expect((await timeline.verifyChain(events)).valid).toBe(true);
    expect(await timeline.verifyChain(events, head)).toEqual({ valid: false, brokenAtSeq: 5 });
  });

  it('does not change what is stored when a copy is altered', async () => {
    const { head, log } = await chainOfFour();
    log[1] = { ...log[1]!, summary: 'Otra cosa distinta' };
    const stored = await readLog(log[0]!.agreementId);
    expect(await timeline.verifyChain(stored, head)).toEqual({ valid: true, brokenAtSeq: null });
  });
});
