import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage';
import {
  AGREEMENT,
  AGREEMENT_ID,
  CONSENT_ID,
  CREATOR,
  STRANGER,
  VISITOR,
  agreementFixture,
  createEnv,
  joinedParticipants,
  seed,
} from './setup';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});

afterAll(async () => {
  await env.cleanup();
});

// The Storage emulator keeps files between tests, and the rules refuse a second upload to the
// same path, so each test gets its own file names.
let counter = 0;
let voiceName = 'nota-0.webm';
let photoName = 'foto-0.jpg';

beforeEach(async () => {
  counter += 1;
  voiceName = `nota-${counter}.webm`;
  photoName = `foto-${counter}.jpg`;
  await env.clearFirestore();
  await env.clearStorage();
});

const audioPath = (name = voiceName) => `agreements/${AGREEMENT_ID}/audio/${name}`;
const photoPath = (name = photoName) => `agreements/${AGREEMENT_ID}/photos/${name}`;
const bytes = (n: number) => new Uint8Array(n).fill(1);

const storageOf = (uid: string | null) =>
  (uid === null ? env.unauthenticatedContext() : env.authenticatedContext(uid)).storage();

const upload = (uid: string | null, path: string, size: number, contentType: string) =>
  uploadBytes(ref(storageOf(uid), path), bytes(size), { contentType });

/** Puts an agreement in the given status so the rules can read it cross-service. */
async function agreementIn(status: string, joined = false) {
  await seed(env, [
    [
      AGREEMENT,
      agreementFixture({
        status,
        consentId: status === 'draft' ? null : CONSENT_ID,
        ...(joined
          ? { participantUids: [CREATOR, VISITOR], participants: joinedParticipants() }
          : {}),
      }),
    ],
  ]);
}

describe('capture needs consent first', () => {
  it('refuses an upload while the agreement is still a draft', async () => {
    await agreementIn('draft');
    await assertFails(upload(CREATOR, audioPath(), 1000, 'audio/webm'));
  });

  it.each(['consented', 'recorded', 'in_review'])(
    'lets the creator upload a voice note when the status is %s',
    async (status) => {
      await agreementIn(status);
      await assertSucceeds(upload(CREATOR, audioPath(), 1000, 'audio/webm;codecs=opus'));
    },
  );

  it.each(['signed', 'invited', 'active', 'cancelled'])(
    'refuses an upload when the status is %s',
    async (status) => {
      await agreementIn(status);
      await assertFails(upload(CREATOR, audioPath(), 1000, 'audio/webm'));
    },
  );
});

describe('who can upload', () => {
  beforeEach(async () => {
    await agreementIn('recorded', true);
  });

  it('refuses the counterpart', async () => {
    await assertFails(upload(VISITOR, audioPath(), 1000, 'audio/webm'));
  });

  it('refuses a stranger and an unauthenticated user', async () => {
    await assertFails(upload(STRANGER, audioPath(), 1000, 'audio/webm'));
    await assertFails(upload(null, audioPath(), 1000, 'audio/webm'));
  });
});

describe('ceilings and types', () => {
  beforeEach(async () => {
    await agreementIn('recorded');
  });

  it('accepts a voice note under 2 MB and refuses one over it', async () => {
    await assertSucceeds(upload(CREATOR, audioPath(`ok-${counter}.webm`), 2 * 1024 * 1024, 'audio/webm'));
    await assertFails(upload(CREATOR, audioPath(`grande-${counter}.webm`), 2 * 1024 * 1024 + 1, 'audio/webm'));
  });

  it('refuses an empty file', async () => {
    await assertFails(upload(CREATOR, audioPath(`vacio-${counter}.webm`), 0, 'audio/webm'));
  });

  it.each(['video/mp4', 'application/pdf', 'text/html', 'image/jpeg'])(
    'refuses %s as a voice note',
    async (type) => {
      await assertFails(upload(CREATOR, audioPath(`x-${counter}.bin`), 1000, type));
    },
  );

  it('accepts a photo under 600 KB and refuses one over it or of another type', async () => {
    await assertSucceeds(upload(CREATOR, photoPath(`a-${counter}.jpg`), 600 * 1024, 'image/jpeg'));
    await assertFails(upload(CREATOR, photoPath(`b-${counter}.jpg`), 600 * 1024 + 1, 'image/jpeg'));
    await assertFails(upload(CREATOR, photoPath(`c-${counter}.gif`), 1000, 'image/gif'));
  });

  it('refuses any other path', async () => {
    await assertFails(upload(CREATOR, `agreements/${AGREEMENT_ID}/otro/x.webm`, 1000, 'audio/webm'));
    await assertFails(upload(CREATOR, 'sueltos/x.webm', 1000, 'audio/webm'));
  });

  it('never accepts a client write to the generated PDF', async () => {
    await assertFails(upload(CREATOR, `agreements/${AGREEMENT_ID}/record.pdf`, 1000, 'application/pdf'));
  });
});

describe('evidence is never replaced or removed', () => {
  beforeEach(async () => {
    await agreementIn('recorded', true);
    await assertSucceeds(upload(CREATOR, audioPath(), 1000, 'audio/webm'));
  });

  it('refuses overwriting a file', async () => {
    await assertFails(upload(CREATOR, audioPath(), 1200, 'audio/webm'));
  });

  it('refuses deleting a file', async () => {
    await assertFails(deleteObject(ref(storageOf(CREATOR), audioPath())));
    await assertFails(deleteObject(ref(storageOf(VISITOR), audioPath())));
  });
});

describe('reading', () => {
  beforeEach(async () => {
    await agreementIn('recorded', true);
    await assertSucceeds(upload(CREATOR, audioPath(), 1000, 'audio/webm'));
  });

  it('lets both participants read', async () => {
    await assertSucceeds(getBytes(ref(storageOf(CREATOR), audioPath())));
    await assertSucceeds(getBytes(ref(storageOf(VISITOR), audioPath())));
  });

  it('refuses a stranger and an unauthenticated user', async () => {
    await assertFails(getBytes(ref(storageOf(STRANGER), audioPath())));
    await assertFails(getBytes(ref(storageOf(null), audioPath())));
  });
});
