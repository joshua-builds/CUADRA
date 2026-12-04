import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { CREATOR, PAST, STRANGER, createEnv, fsOf, seed } from './setup';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

const user = (uid: string, extra: Record<string, unknown> = {}) => ({
  uid,
  displayName: 'Maestro Demo',
  createdAt: serverTimestamp(),
  ...extra,
});

describe('the user document', () => {
  it('lets a user create their own document with a nickname', async () => {
    await assertSucceeds(setDoc(doc(fsOf(env, CREATOR), `users/${CREATOR}`), user(CREATOR)));
  });

  it('accepts an optional district', async () => {
    await assertSucceeds(
      setDoc(doc(fsOf(env, CREATOR), `users/${CREATOR}`), user(CREATOR, { district: 'Comas' })),
    );
  });

  it('refuses creating a document for someone else', async () => {
    await assertFails(setDoc(doc(fsOf(env, STRANGER), `users/${CREATOR}`), user(CREATOR)));
  });

  it('refuses a document whose uid field is another uid', async () => {
    await assertFails(setDoc(doc(fsOf(env, CREATOR), `users/${CREATOR}`), user(STRANGER)));
  });

  it('refuses an unauthenticated create', async () => {
    await assertFails(setDoc(doc(fsOf(env, null), `users/${CREATOR}`), user(CREATOR)));
  });

  it.each(['fingerprint', 'biometricTemplate', 'faceEmbedding', 'dni', 'phone', 'address', 'location'])(
    'refuses the personal field %s',
    async (field) => {
      await assertFails(setDoc(doc(fsOf(env, CREATOR), `users/${CREATOR}`), user(CREATOR, { [field]: 'x' })));
    },
  );

  it('refuses a client-supplied creation time', async () => {
    await assertFails(
      setDoc(doc(fsOf(env, CREATOR), `users/${CREATOR}`), user(CREATOR, { createdAt: new Date(1_600_000_000_000) })),
    );
  });

  it('refuses an empty or oversized nickname', async () => {
    await assertFails(setDoc(doc(fsOf(env, CREATOR), `users/${CREATOR}`), user(CREATOR, { displayName: '' })));
    await assertFails(
      setDoc(doc(fsOf(env, CREATOR), `users/${CREATOR}`), user(CREATOR, { displayName: 'x'.repeat(121) })),
    );
  });

  describe('once it exists', () => {
    beforeEach(async () => {
      await seed(env, [[`users/${CREATOR}`, { uid: CREATOR, displayName: 'Maestro Demo', createdAt: PAST }]]);
    });

    it('lets the owner read and rename', async () => {
      await assertSucceeds(getDoc(doc(fsOf(env, CREATOR), `users/${CREATOR}`)));
      await assertSucceeds(updateDoc(doc(fsOf(env, CREATOR), `users/${CREATOR}`), { displayName: 'Otro Apodo' }));
    });

    it('refuses another user reading it', async () => {
      await assertFails(getDoc(doc(fsOf(env, STRANGER), `users/${CREATOR}`)));
    });

    it('refuses changing the creation time or the uid', async () => {
      await assertFails(updateDoc(doc(fsOf(env, CREATOR), `users/${CREATOR}`), { createdAt: serverTimestamp() }));
      await assertFails(updateDoc(doc(fsOf(env, CREATOR), `users/${CREATOR}`), { uid: STRANGER }));
    });

    it('refuses adding a personal field later', async () => {
      await assertFails(updateDoc(doc(fsOf(env, CREATOR), `users/${CREATOR}`), { dni: '12345678' }));
    });

    it('refuses deleting the account from the client', async () => {
      await assertFails(deleteDoc(doc(fsOf(env, CREATOR), `users/${CREATOR}`)));
    });
  });
});

describe('credentials', () => {
  const cred = (extra: Record<string, unknown> = {}) => ({
    credentialId: 'cred-1',
    publicKey: 'MFkwEwYHKoZIzj0CAQYI',
    createdAt: serverTimestamp(),
    ...extra,
  });
  const path = `users/${CREATOR}/credentials/cred-1`;

  it('lets the owner store a public key and credential id', async () => {
    await assertSucceeds(setDoc(doc(fsOf(env, CREATOR), path), cred()));
  });

  it('refuses a private key or any biometric field', async () => {
    await assertFails(setDoc(doc(fsOf(env, CREATOR), path), cred({ privateKey: 'x' })));
    await assertFails(setDoc(doc(fsOf(env, CREATOR), path), cred({ fingerprint: 'x' })));
    await assertFails(setDoc(doc(fsOf(env, CREATOR), path), cred({ biometricTemplate: 'x' })));
  });

  it('refuses a credential id that does not match the document id', async () => {
    await assertFails(setDoc(doc(fsOf(env, CREATOR), path), cred({ credentialId: 'otro' })));
  });

  it('refuses another user writing or reading', async () => {
    await assertFails(setDoc(doc(fsOf(env, STRANGER), path), cred()));
    await seed(env, [[path, { credentialId: 'cred-1', publicKey: 'x', createdAt: PAST }]]);
    await assertFails(getDoc(doc(fsOf(env, STRANGER), path)));
  });

  it('is never rewritten or removed', async () => {
    await seed(env, [[path, { credentialId: 'cred-1', publicKey: 'x', createdAt: PAST }]]);
    await assertFails(updateDoc(doc(fsOf(env, CREATOR), path), { publicKey: 'otra' }));
    await assertFails(deleteDoc(doc(fsOf(env, CREATOR), path)));
  });
});

describe('consents', () => {
  const consent = (extra: Record<string, unknown> = {}) => ({
    noticeVersion: 'v1',
    acceptedAt: serverTimestamp(),
    heard: true,
    channel: 'audio',
    locale: 'es',
    ...extra,
  });
  const path = `users/${CREATOR}/consents/c1`;

  it('lets the owner record a consent once the notice was heard', async () => {
    await assertSucceeds(setDoc(doc(fsOf(env, CREATOR), path), consent()));
  });

  it('refuses a consent where the spoken notice was not heard to the end', async () => {
    await assertFails(setDoc(doc(fsOf(env, CREATOR), path), consent({ heard: false })));
  });

  it('accepts a notice read as text on a phone without a voice, recorded as not heard', async () => {
    await assertSucceeds(setDoc(doc(fsOf(env, CREATOR), path), consent({ channel: 'text', heard: false })));
  });

  it('refuses a text notice that claims it was heard', async () => {
    await assertFails(setDoc(doc(fsOf(env, CREATOR), path), consent({ channel: 'text', heard: true })));
  });

  it.each([
    ['an unknown channel', { channel: 'video' }],
    ['a missing channel', { channel: undefined }],
    ['an unknown language', { locale: 'qu' }],
    ['heard that is not a boolean', { heard: 'yes' }],
  ])('refuses %s', async (_label, extra) => {
    const data: Record<string, unknown> = consent(extra);
    for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k];
    await assertFails(setDoc(doc(fsOf(env, CREATOR), path), data));
  });

  it('refuses a consent without the version of the notice', async () => {
    const { noticeVersion: _omit, ...rest } = consent();
    await assertFails(setDoc(doc(fsOf(env, CREATOR), path), rest));
  });

  it('refuses a client-supplied acceptance time', async () => {
    await assertFails(setDoc(doc(fsOf(env, CREATOR), path), consent({ acceptedAt: new Date(1_600_000_000_000) })));
  });

  it('refuses extra fields such as a transcript', async () => {
    await assertFails(setDoc(doc(fsOf(env, CREATOR), path), consent({ transcript: 'x' })));
  });

  it('refuses recording a consent for another user', async () => {
    await assertFails(setDoc(doc(fsOf(env, STRANGER), path), consent()));
  });

  it('cannot be rewritten or removed, so a later wording change cannot alter it', async () => {
    await seed(env, [[path, { noticeVersion: 'v1', acceptedAt: PAST, heard: true, channel: 'audio', locale: 'es' }]]);
    await assertFails(updateDoc(doc(fsOf(env, CREATOR), path), { noticeVersion: 'v2' }));
    await assertFails(deleteDoc(doc(fsOf(env, CREATOR), path)));
  });

  it('refuses another user reading it', async () => {
    await seed(env, [[path, { noticeVersion: 'v1', acceptedAt: PAST, heard: true, channel: 'audio', locale: 'es' }]]);
    await assertFails(getDoc(doc(fsOf(env, STRANGER), path)));
    await assertSucceeds(getDoc(doc(fsOf(env, CREATOR), path)));
  });
});
