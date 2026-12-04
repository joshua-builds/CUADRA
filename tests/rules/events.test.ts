import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  AGREEMENT,
  CREATOR,
  STRANGER,
  VISITOR,
  createEnv,
  eventDoc,
  eventHash,
  eventPath,
  fsOf,
  hex64,
  seedJoined,
} from './setup';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});

afterAll(async () => {
  await env.cleanup();
});

// An active agreement whose chain already holds events 1 to 3.
beforeEach(async () => {
  await env.clearFirestore();
  await seedJoined(env, { status: 'active' });
});

/** Appends event 4 and moves the chain head to it, in one batch, as the client does. */
function append(uid: string, event: Record<string, unknown>, head: string | null = eventHash(4)) {
  const db = fsOf(env, uid);
  const batch = writeBatch(db);
  batch.update(doc(db, AGREEMENT), { chainHead: head, updatedAt: 8 });
  batch.set(doc(db, eventPath(4)), event);
  return batch.commit();
}

const next = (overrides: Record<string, unknown> = {}, actor: string = CREATOR) => ({
  ...eventDoc(4, eventHash(3), 'note_added', actor),
  ...overrides,
});

describe('appending to the chain', () => {
  it('lets the creator append an event and move the chain head', async () => {
    await assertSucceeds(append(CREATOR, next()));
  });

  it('lets the counterpart append an event', async () => {
    await assertSucceeds(append(VISITOR, next({}, VISITOR)));
  });

  it('refuses an event that does not move the chain head', async () => {
    const db = fsOf(env, CREATOR);
    await assertFails(
      writeBatch(db).set(doc(db, eventPath(4)), next()).commit(),
    );
  });

  it('refuses moving the chain head to an event that does not exist', async () => {
    await assertFails(updateDoc(doc(fsOf(env, CREATOR), AGREEMENT), { chainHead: eventHash(4), updatedAt: 8 }));
  });

  it('refuses an event that points at the wrong predecessor', async () => {
    await assertFails(append(CREATOR, next({ prevHash: eventHash(2) })));
  });

  it('refuses a missing predecessor on a later event', async () => {
    await assertFails(append(CREATOR, next({ prevHash: null })));
  });

  it('refuses a gap in the sequence', async () => {
    await assertFails(append(CREATOR, next({ seq: 6 })));
  });

  it('refuses repeating a sequence number', async () => {
    await assertFails(append(CREATOR, next({ seq: 3 })));
  });

  it('refuses a fork: an event that follows an older event while the head moved on', async () => {
    // seq 3 does follow event 2, so the sequence looks fine. The head is event 3, so it is refused.
    await assertFails(append(CREATOR, next({ seq: 3, prevHash: eventHash(2) })));
  });

  it('refuses a document id that is not the event hash', async () => {
    const db = fsOf(env, CREATOR);
    const batch = writeBatch(db);
    batch.update(doc(db, AGREEMENT), { chainHead: eventHash(4), updatedAt: 8 });
    batch.set(doc(db, `${AGREEMENT}/events/${hex64(0x77)}`), next());
    await assertFails(batch.commit());
  });

  it('refuses an event signed as someone else', async () => {
    await assertFails(append(CREATOR, next({ actorUid: VISITOR })));
  });

  it('refuses a client-supplied certifiedAt', async () => {
    // Backdating is exactly what the server clock exists to prevent.
    await assertFails(append(CREATOR, next({ certifiedAt: new Date(1_600_000_000_000) })));
  });

  it('refuses an event from a stranger', async () => {
    await assertFails(append(STRANGER, next({}, STRANGER)));
  });

  it('refuses an unknown kind', async () => {
    await assertFails(append(CREATOR, next({ kind: 'payment_made' })));
  });

  it('refuses an extra field such as a transcript', async () => {
    await assertFails(append(CREATOR, next({ transcript: 'texto de la conversación' })));
  });

  it('refuses an empty or oversized summary', async () => {
    await assertFails(append(CREATOR, next({ summary: '' })));
    await assertFails(append(CREATOR, next({ summary: 'x'.repeat(281) })));
  });

  it('refuses an event for another agreement', async () => {
    await assertFails(append(CREATOR, next({ agreementId: 'other' })));
  });
});

describe('the log is append-only', () => {
  it('refuses updating an event', async () => {
    await assertFails(updateDoc(doc(fsOf(env, CREATOR), eventPath(3)), { summary: 'otra cosa' }));
  });

  it('refuses deleting an event', async () => {
    await assertFails(deleteDoc(doc(fsOf(env, CREATOR), eventPath(3))));
  });

  it('refuses the counterpart updating or deleting an event', async () => {
    await assertFails(updateDoc(doc(fsOf(env, VISITOR), eventPath(2)), { summary: 'otra cosa' }));
    await assertFails(deleteDoc(doc(fsOf(env, VISITOR), eventPath(2))));
  });
});

describe('reading the log', () => {
  it('lets a participant read an event', async () => {
    await assertSucceeds(getDoc(doc(fsOf(env, VISITOR), eventPath(1))));
  });

  it('refuses a stranger', async () => {
    await assertFails(getDoc(doc(fsOf(env, STRANGER), eventPath(1))));
  });

  it('refuses an unauthenticated read', async () => {
    await assertFails(getDoc(doc(fsOf(env, null), eventPath(1))));
  });
});
