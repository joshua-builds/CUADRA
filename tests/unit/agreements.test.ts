import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as agreements from '@/features/agreements';
import {
  AccessDeniedError,
  AgreementNotFoundError,
  IncompleteTermsError,
  InvalidAgreementInputError,
  StaleStatusError,
  TermsFrozenError,
  computeContentHash,
} from '@/features/agreements';
import {
  NotSignedInError,
  resetStore,
  seedAgreements,
  setClock,
  setCurrentUser,
  setLatency,
} from '@/features/store/memory';
import { agreementSchema, sha256Schema } from '@/shared/schemas';
import {
  AGREEMENT_TRANSITIONS,
  InvalidTransitionError,
  canTransition,
  isTerminal,
  termsAreFrozen,
} from '@/shared/transitions';
import type { Agreement, AgreementStatus, DraftTerms } from '@/shared/types';

const CREATOR = { uid: 'creator-uid', displayName: 'Rosa Quispe' };
const COUNTERPART_UID = 'counterpart-uid';
const STRANGER = { uid: 'stranger-uid', displayName: 'Otra Persona' };

const ALL_STATUSES = Object.keys(AGREEMENT_TRANSITIONS) as AgreementStatus[];

const fullTerms: DraftTerms = {
  what: 'Pintar la fachada de la casa',
  amount: { minorUnits: 125_000, currency: 'PEN' },
  deadline: '2025-12-20',
  includes: ['Pintura', 'Andamio'],
  excludes: ['Resane de grietas'],
  place: 'Los Olivos',
};

const openTerms: DraftTerms = {
  what: 'Pintar la fachada de la casa',
  amount: null,
  deadline: null,
  includes: [],
  excludes: [],
  place: null,
};

/** A valid stored agreement. The hash is real so the document passes its schema. */
async function fixture(overrides: Partial<Agreement> = {}): Promise<Agreement> {
  const terms = overrides.terms ?? fullTerms;
  return {
    id: `agr_fixture_${Math.random().toString(36).slice(2)}`,
    status: 'draft',
    terms,
    participants: [
      {
        uid: CREATOR.uid,
        role: 'provider',
        displayName: CREATOR.displayName,
        phoneHash: null,
        proofLevel: 'confirmed',
        confirmedAt: null,
      },
      {
        uid: null,
        role: 'client',
        displayName: 'Carlos Rojas',
        phoneHash: null,
        proofLevel: 'confirmed',
        confirmedAt: null,
      },
    ],
    participantUids: [CREATOR.uid],
    contentHash: await computeContentHash(terms),
    chainHead: null,
    declaredAt: 1_700_000_000_000,
    certifiedAt: 1_700_000_000_500,
    createdBy: CREATOR.uid,
    updatedAt: 1_700_000_000_500,
    ...overrides,
  };
}

/** Lists the user's agreements the way a screen would receive them. */
async function listMine(): Promise<readonly Agreement[]> {
  return new Promise((resolve) => {
    const stop = agreements.subscribeToMine(CREATOR.uid, (list) => {
      stop();
      resolve(list);
    });
  });
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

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

describe('create', () => {
  const input = { terms: fullTerms, creatorRole: 'provider' as const, counterpartName: 'Carlos Rojas' };

  it('creates a draft that passes the agreement schema', async () => {
    const created = await agreements.create(input);
    expect(agreementSchema.safeParse(created).success).toBe(true);
    expect(created.status).toBe('draft');
    expect(created.terms).toEqual(fullTerms);
    expect(created.createdBy).toBe(CREATOR.uid);
    expect(created.participantUids).toEqual([CREATOR.uid]);
    // The chain starts with the "created" event. See tests/unit/timeline.test.ts.
    expect(sha256Schema.safeParse(created.chainHead).success).toBe(true);
  });

  it('hashes the terms', async () => {
    const created = await agreements.create(input);
    expect(sha256Schema.safeParse(created.contentHash).success).toBe(true);
    expect(created.contentHash).toBe(await computeContentHash(fullTerms));
  });

  it('records both parties, with the counterpart not yet identified', async () => {
    const created = await agreements.create(input);
    expect(created.participants).toEqual([
      {
        uid: CREATOR.uid,
        role: 'provider',
        displayName: 'Rosa Quispe',
        phoneHash: null,
        proofLevel: 'confirmed',
        confirmedAt: null,
      },
      {
        uid: null,
        role: 'client',
        displayName: 'Carlos Rojas',
        phoneHash: null,
        proofLevel: 'confirmed',
        confirmedAt: null,
      },
    ]);
  });

  it('gives the counterpart the opposite role', async () => {
    const created = await agreements.create({ ...input, creatorRole: 'client' });
    expect(created.participants.map((p) => p.role)).toEqual(['client', 'provider']);
  });

  it('keeps the device clock and the server clock apart', async () => {
    const created = await agreements.create(input);
    expect(created.certifiedAt).not.toBeNull();
    expect(created.certifiedAt!).toBeGreaterThan(created.declaredAt);
    expect(created.updatedAt).toBe(created.certifiedAt);
  });

  it('trims the text it stores', async () => {
    const created = await agreements.create({
      ...input,
      terms: { ...fullTerms, what: '  Pintar la fachada de la casa  ' },
    });
    expect(created.terms.what).toBe('Pintar la fachada de la casa');
  });

  it('gives each agreement its own id', async () => {
    const a = await agreements.create(input);
    const b = await agreements.create(input);
    expect(a.id).not.toBe(b.id);
  });

  it('can be read back with get', async () => {
    const created = await agreements.create(input);
    expect(await agreements.get(created.id)).toEqual(created);
  });

  it('does not let the caller change the stored copy', async () => {
    const created = await agreements.create(input);
    (created.terms as DraftTerms).what = 'Cambiado desde afuera';
    expect((await agreements.get(created.id))?.terms.what).toBe(fullTerms.what);
  });

  it('waits the simulated delay', async () => {
    setLatency(40, 40);
    const started = performance.now();
    await agreements.create(input);
    expect(performance.now() - started).toBeGreaterThanOrEqual(35);
  });

  describe('rejections', () => {
    it('rejects a description that is too short', async () => {
      const call = agreements.create({ ...input, terms: { ...fullTerms, what: 'ab' } });
      await expect(call).rejects.toBeInstanceOf(InvalidAgreementInputError);
      await expect(call).rejects.toMatchObject({ paths: ['what'] });
    });

    it('rejects an amount that is not a whole number of minor units', async () => {
      const terms = { ...fullTerms, amount: { minorUnits: 1250.5, currency: 'PEN' as const } };
      await expect(agreements.create({ ...input, terms })).rejects.toMatchObject({
        paths: ['amount.minorUnits'],
      });
    });

    it('rejects a blank counterpart name', async () => {
      const call = agreements.create({ ...input, counterpartName: '   ' });
      await expect(call).rejects.toMatchObject({ paths: ['counterpartName'] });
    });

    it('rejects an unknown role', async () => {
      const bad = { ...input, creatorRole: 'worker' } as unknown as typeof input;
      await expect(agreements.create(bad)).rejects.toMatchObject({ paths: ['creatorRole'] });
    });

    it('reports every bad field at once', async () => {
      const call = agreements.create({
        terms: { ...fullTerms, what: 'ab' },
        creatorRole: 'provider',
        counterpartName: '',
      });
      await expect(call).rejects.toMatchObject({ paths: ['counterpartName', 'what'] });
    });

    it('stores nothing when it rejects', async () => {
      await agreements.create({ ...input, counterpartName: '' }).catch(() => undefined);
      expect(await listMine()).toEqual([]);
    });

    it('needs a signed-in user', async () => {
      setCurrentUser(null);
      await expect(agreements.create(input)).rejects.toBeInstanceOf(NotSignedInError);
    });
  });
});

describe('get', () => {
  it('returns null for an id that does not exist', async () => {
    expect(await agreements.get('agr_nope')).toBeNull();
  });

  it('returns null for someone who is not part of the agreement', async () => {
    const doc = await fixture();
    seedAgreements([doc]);
    setCurrentUser(STRANGER);
    expect(await agreements.get(doc.id)).toBeNull();
  });

  it('lets the counterpart read once they take part', async () => {
    const doc = await fixture({ participantUids: [CREATOR.uid, COUNTERPART_UID] });
    seedAgreements([doc]);
    setCurrentUser({ uid: COUNTERPART_UID, displayName: 'Carlos Rojas' });
    expect((await agreements.get(doc.id))?.id).toBe(doc.id);
  });

  it('needs a signed-in user', async () => {
    setCurrentUser(null);
    await expect(agreements.get('x')).rejects.toBeInstanceOf(NotSignedInError);
  });
});

describe('subscribeToMine', () => {
  it('delivers an empty list first when there is nothing yet', async () => {
    expect(await listMine()).toEqual([]);
  });

  it('delivers the list again after each change', async () => {
    const lists: (readonly Agreement[])[] = [];
    const stop = agreements.subscribeToMine(CREATOR.uid, (list) => lists.push(list));
    await flush();
    const created = await agreements.create({
      terms: fullTerms,
      creatorRole: 'provider',
      counterpartName: 'Carlos Rojas',
    });
    await flush();
    await agreements.transition(created.id, 'draft', 'consented');
    await flush();
    stop();

    expect(lists.map((list) => list.length)).toEqual([0, 1, 1]);
    expect(lists[1]?.[0]?.status).toBe('draft');
    expect(lists[2]?.[0]?.status).toBe('consented');
  });

  it('orders newest first', async () => {
    const older = await fixture({ declaredAt: 1_700_000_000_000 });
    const newer = await fixture({ declaredAt: 1_700_000_900_000 });
    seedAgreements([older, newer]);
    expect((await listMine()).map((a) => a.id)).toEqual([newer.id, older.id]);
  });

  it('breaks a tie by the order they were added, latest first', async () => {
    const first = await fixture({ declaredAt: 1_700_000_000_000 });
    const second = await fixture({ declaredAt: 1_700_000_000_000 });
    seedAgreements([first, second]);
    expect((await listMine()).map((a) => a.id)).toEqual([second.id, first.id]);
  });

  it('lists only the agreements the user takes part in', async () => {
    const mine = await fixture();
    const theirs = await fixture({
      createdBy: STRANGER.uid,
      participantUids: [STRANGER.uid],
    });
    seedAgreements([mine, theirs]);
    expect((await listMine()).map((a) => a.id)).toEqual([mine.id]);
  });

  it('includes an agreement where the user is the counterpart', async () => {
    const doc = await fixture({ participantUids: [STRANGER.uid, CREATOR.uid], createdBy: STRANGER.uid });
    seedAgreements([doc]);
    expect((await listMine()).map((a) => a.id)).toEqual([doc.id]);
  });

  it('stops delivering after unsubscribe', async () => {
    const lists: (readonly Agreement[])[] = [];
    const stop = agreements.subscribeToMine(CREATOR.uid, (list) => lists.push(list));
    await flush();
    stop();
    seedAgreements([await fixture()]);
    await flush();
    expect(lists).toHaveLength(1);
  });

  it('delivers nothing when it is stopped before the first list arrives', async () => {
    const lists: (readonly Agreement[])[] = [];
    const stop = agreements.subscribeToMine(CREATOR.uid, (list) => lists.push(list));
    stop();
    await flush();
    expect(lists).toEqual([]);
  });

  it('hands out copies, not the stored documents', async () => {
    seedAgreements([await fixture()]);
    const first = await listMine();
    (first[0]!.terms as DraftTerms).what = 'Cambiado desde afuera';
    expect((await listMine())[0]?.terms.what).toBe(fullTerms.what);
  });

  it('refuses a uid other than the signed-in user', () => {
    expect(() => agreements.subscribeToMine(STRANGER.uid, () => undefined)).toThrow(
      AccessDeniedError,
    );
  });

  it('needs a signed-in user', () => {
    setCurrentUser(null);
    expect(() => agreements.subscribeToMine(CREATOR.uid, () => undefined)).toThrow(
      NotSignedInError,
    );
  });
});

describe('updateTerms', () => {
  const newTerms: DraftTerms = { ...fullTerms, what: 'Pintar la fachada y la reja' };

  it('replaces the terms and recomputes the hash', async () => {
    const doc = await fixture();
    seedAgreements([doc]);
    const updated = await agreements.updateTerms(doc.id, newTerms);

    expect(updated.terms).toEqual(newTerms);
    expect(updated.contentHash).not.toBe(doc.contentHash);
    expect(updated.contentHash).toBe(await computeContentHash(newTerms));
    expect((await agreements.get(doc.id))?.contentHash).toBe(updated.contentHash);
  });

  it('moves updatedAt forward and keeps the rest of the record', async () => {
    const doc = await fixture();
    seedAgreements([doc]);
    const updated = await agreements.updateTerms(doc.id, newTerms);

    expect(updated.updatedAt).toBeGreaterThan(doc.updatedAt);
    expect(updated.status).toBe(doc.status);
    expect(updated.createdBy).toBe(doc.createdBy);
    expect(updated.declaredAt).toBe(doc.declaredAt);
    expect(updated.certifiedAt).toBe(doc.certifiedAt);
    expect(updated.participants).toEqual(doc.participants);
  });

  it('is allowed in every status before the signature', async () => {
    const editable = ALL_STATUSES.filter((s) => !termsAreFrozen(s) && !isTerminal(s));
    expect(editable).toEqual(['draft', 'consented', 'recorded', 'in_review']);
    for (const status of editable) {
      const doc = await fixture({ status });
      seedAgreements([doc]);
      const updated = await agreements.updateTerms(doc.id, newTerms);
      expect(updated.terms.what, status).toBe(newTerms.what);
    }
  });

  it('is rejected in every status where the terms are frozen or the agreement is closed', async () => {
    const closed = ALL_STATUSES.filter((s) => termsAreFrozen(s) || isTerminal(s));
    expect(closed).toContain('signed');
    expect(closed).toContain('cancelled');
    for (const status of closed) {
      const doc = await fixture({ status });
      seedAgreements([doc]);
      await expect(agreements.updateTerms(doc.id, newTerms), status).rejects.toBeInstanceOf(
        TermsFrozenError,
      );
      const stored = await agreements.get(doc.id);
      expect(stored?.terms, status).toEqual(fullTerms);
      expect(stored?.contentHash, status).toBe(doc.contentHash);
    }
  });

  it('reports the status that blocked it', async () => {
    const doc = await fixture({ status: 'signed' });
    seedAgreements([doc]);
    await expect(agreements.updateTerms(doc.id, newTerms)).rejects.toMatchObject({
      status: 'signed',
    });
  });

  it('rejects terms that fail validation and leaves the agreement alone', async () => {
    const doc = await fixture();
    seedAgreements([doc]);
    const bad = { ...newTerms, what: 'ab' };
    await expect(agreements.updateTerms(doc.id, bad)).rejects.toBeInstanceOf(
      InvalidAgreementInputError,
    );
    expect((await agreements.get(doc.id))?.terms).toEqual(fullTerms);
  });

  it('rejects an unknown id', async () => {
    await expect(agreements.updateTerms('agr_nope', newTerms)).rejects.toBeInstanceOf(
      AgreementNotFoundError,
    );
  });

  it('treats a stranger as if the agreement did not exist', async () => {
    const doc = await fixture();
    seedAgreements([doc]);
    setCurrentUser(STRANGER);
    await expect(agreements.updateTerms(doc.id, newTerms)).rejects.toBeInstanceOf(
      AgreementNotFoundError,
    );
  });

  it('refuses the counterpart, who takes part but did not create it', async () => {
    const doc = await fixture({ participantUids: [CREATOR.uid, COUNTERPART_UID] });
    seedAgreements([doc]);
    setCurrentUser({ uid: COUNTERPART_UID, displayName: 'Carlos Rojas' });
    await expect(agreements.updateTerms(doc.id, newTerms)).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
    expect((await agreements.get(doc.id))?.terms).toEqual(fullTerms);
  });

  it('is rejected when the signature lands while the hash is being computed', async () => {
    const doc = await fixture({ status: 'in_review' });
    seedAgreements([doc]);
    const edit = agreements.updateTerms(doc.id, newTerms);
    await agreements.transition(doc.id, 'in_review', 'signed');
    await expect(edit).rejects.toBeInstanceOf(TermsFrozenError);
    expect((await agreements.get(doc.id))?.contentHash).toBe(doc.contentHash);
  });

  it('needs a signed-in user', async () => {
    setCurrentUser(null);
    await expect(agreements.updateTerms('x', newTerms)).rejects.toBeInstanceOf(NotSignedInError);
  });
});

describe('transition', () => {
  it('walks the whole creator path and keeps the hash fixed', async () => {
    const created = await agreements.create({
      terms: fullTerms,
      creatorRole: 'provider',
      counterpartName: 'Carlos Rojas',
    });
    const path: AgreementStatus[] = ['draft', 'consented', 'recorded', 'in_review', 'signed', 'invited'];
    let previousUpdatedAt = created.updatedAt;

    for (let i = 0; i < path.length - 1; i += 1) {
      const from = path[i]!;
      const to = path[i + 1]!;
      const moved = await agreements.transition(created.id, from, to);
      expect(moved.status).toBe(to);
      expect(moved.updatedAt).toBeGreaterThan(previousUpdatedAt);
      expect(moved.contentHash).toBe(created.contentHash);
      previousUpdatedAt = moved.updatedAt;
    }
    expect((await agreements.get(created.id))?.status).toBe('invited');
  });

  it('allows going back from review to record again', async () => {
    const doc = await fixture({ status: 'in_review' });
    seedAgreements([doc]);
    expect((await agreements.transition(doc.id, 'in_review', 'recorded')).status).toBe('recorded');
  });

  it('lets the counterpart refuse once they take part', async () => {
    const doc = await fixture({ status: 'invited', participantUids: [CREATOR.uid, COUNTERPART_UID] });
    seedAgreements([doc]);
    setCurrentUser({ uid: COUNTERPART_UID, displayName: 'Carlos Rojas' });
    expect((await agreements.transition(doc.id, 'invited', 'declined')).status).toBe('declined');
  });

  it('rejects every move that the state machine does not allow, and changes nothing', async () => {
    for (const from of ALL_STATUSES) {
      const doc = await fixture({ status: from });
      seedAgreements([doc]);
      for (const to of ALL_STATUSES) {
        if (canTransition(from, to)) continue;
        await expect(agreements.transition(doc.id, from, to), `${from} -> ${to}`).rejects.toBeInstanceOf(
          InvalidTransitionError,
        );
      }
      expect((await agreements.get(doc.id))?.status, from).toBe(from);
    }
  });

  it('checks the state machine before looking anything up', async () => {
    await expect(agreements.transition('agr_nope', 'draft', 'active')).rejects.toBeInstanceOf(
      InvalidTransitionError,
    );
  });

  it('rejects a call that acts on an outdated status', async () => {
    const doc = await fixture({ status: 'consented' });
    seedAgreements([doc]);
    const call = agreements.transition(doc.id, 'draft', 'consented');
    await expect(call).rejects.toBeInstanceOf(StaleStatusError);
    await expect(call).rejects.toMatchObject({ expected: 'draft', actual: 'consented' });
    expect((await agreements.get(doc.id))?.status).toBe('consented');
  });

  it('lets only one of two simultaneous identical moves through', async () => {
    const doc = await fixture({ status: 'draft' });
    seedAgreements([doc]);
    const results = await Promise.allSettled([
      agreements.transition(doc.id, 'draft', 'consented'),
      agreements.transition(doc.id, 'draft', 'consented'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failed = results.find((r) => r.status === 'rejected');
    expect(failed && 'reason' in failed && failed.reason).toBeInstanceOf(StaleStatusError);
  });

  describe('signing', () => {
    it('needs the amount and the deadline', async () => {
      const doc = await fixture({ status: 'in_review', terms: openTerms });
      seedAgreements([doc]);
      const call = agreements.transition(doc.id, 'in_review', 'signed');
      await expect(call).rejects.toBeInstanceOf(IncompleteTermsError);
      await expect(call).rejects.toMatchObject({ missing: ['amount', 'deadline'] });
      expect((await agreements.get(doc.id))?.status).toBe('in_review');
    });

    it('names only what is missing', async () => {
      const doc = await fixture({
        status: 'in_review',
        terms: { ...openTerms, amount: fullTerms.amount },
      });
      seedAgreements([doc]);
      await expect(agreements.transition(doc.id, 'in_review', 'signed')).rejects.toMatchObject({
        missing: ['deadline'],
      });
    });

    it('does not ask for them on other moves', async () => {
      const doc = await fixture({ status: 'draft', terms: openTerms });
      seedAgreements([doc]);
      expect((await agreements.transition(doc.id, 'draft', 'consented')).status).toBe('consented');
    });
  });

  describe('access', () => {
    it('rejects an unknown id', async () => {
      await expect(agreements.transition('agr_nope', 'draft', 'consented')).rejects.toBeInstanceOf(
        AgreementNotFoundError,
      );
    });

    it('treats a stranger as if the agreement did not exist', async () => {
      const doc = await fixture();
      seedAgreements([doc]);
      setCurrentUser(STRANGER);
      await expect(agreements.transition(doc.id, 'draft', 'consented')).rejects.toBeInstanceOf(
        AgreementNotFoundError,
      );
    });

    it('needs a signed-in user', async () => {
      setCurrentUser(null);
      await expect(agreements.transition('x', 'draft', 'consented')).rejects.toBeInstanceOf(
        NotSignedInError,
      );
    });
  });
});
