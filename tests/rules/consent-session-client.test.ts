/**
 * The consent and session code in src/features, run against the real security rules.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, Timestamp, type Firestore } from 'firebase/firestore';
import { ConsentError, CURRENT_NOTICE_VERSION, give, hasValidConsent } from '@/features/consent';
import { NicknameError, startSession, type SessionProvider } from '@/features/session';
import { CREATOR, STRANGER, createEnv, fsOf } from './setup';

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

const db = (uid: string) => fsOf(env, uid) as unknown as Firestore;

describe('consent from the client', () => {
  it('stores a spoken notice heard to the end, with version, channel, language and server time', async () => {
    const id = await give({ db: db(CREATOR), uid: CREATOR }, { noticeVersion: CURRENT_NOTICE_VERSION, channel: 'audio', heard: true, locale: 'es' });
    const stored = (await getDoc(doc(db(CREATOR), 'users', CREATOR, 'consents', id))).data();
    expect(stored).toMatchObject({ noticeVersion: CURRENT_NOTICE_VERSION, channel: 'audio', heard: true, locale: 'es' });
    expect(stored?.acceptedAt).toBeInstanceOf(Timestamp);
    expect(await hasValidConsent({ db: db(CREATOR), uid: CREATOR }, id)).toBe(true);
  });

  it('stores a notice read as text, recorded as not heard', async () => {
    const id = await give({ db: db(CREATOR), uid: CREATOR }, { noticeVersion: CURRENT_NOTICE_VERSION, channel: 'text', heard: false, locale: 'en' });
    expect(await hasValidConsent({ db: db(CREATOR), uid: CREATOR }, id)).toBe(true);
  });

  it('refuses a spoken notice that was cut off, before touching the database', async () => {
    await expect(
      give({ db: db(CREATOR), uid: CREATOR }, { noticeVersion: CURRENT_NOTICE_VERSION, channel: 'audio', heard: false, locale: 'es' }),
    ).rejects.toBeInstanceOf(ConsentError);
  });

  it('cannot store a consent for someone else', async () => {
    await expect(
      give({ db: db(STRANGER), uid: CREATOR }, { noticeVersion: CURRENT_NOTICE_VERSION, channel: 'audio', heard: true, locale: 'es' }),
    ).rejects.toThrow();
  });

  it('a consent that does not exist is not valid', async () => {
    expect(await hasValidConsent({ db: db(CREATOR), uid: CREATOR }, 'no-existe')).toBe(false);
  });
});

describe('anonymous session with a nickname', () => {
  const provider = (uid: string, signedIn = false): SessionProvider & { signIns: number } => {
    let current = signedIn ? uid : null;
    const p = {
      kind: 'anonymous' as const,
      signIns: 0,
      currentUid: () => current,
      signIn: async () => {
        p.signIns += 1;
        current = uid;
        return uid;
      },
    };
    return p;
  };

  it('signs in and stores only the nickname and the creation time', async () => {
    const p = provider(CREATOR);
    const s = await startSession({ db: db(CREATOR), provider: p }, '  Maestro   Demo ');
    expect(s).toEqual({ uid: CREATOR, displayName: 'Maestro Demo', provider: 'anonymous' });
    expect(p.signIns).toBe(1);
    const stored = (await getDoc(doc(db(CREATOR), 'users', CREATOR))).data();
    expect(Object.keys(stored ?? {}).sort()).toEqual(['createdAt', 'displayName', 'uid']);
  });

  it('a second call renames, without a new account or a new sign-in', async () => {
    const p = provider(CREATOR);
    await startSession({ db: db(CREATOR), provider: p }, 'Maestro Demo');
    await startSession({ db: db(CREATOR), provider: p }, 'Otro Apodo');
    expect(p.signIns).toBe(1);
    expect((await getDoc(doc(db(CREATOR), 'users', CREATOR))).data()?.displayName).toBe('Otro Apodo');
  });

  it('refuses a nickname that looks like a DNI or a phone, before signing in', async () => {
    const p = provider(CREATOR);
    await expect(startSession({ db: db(CREATOR), provider: p }, '987654321')).rejects.toBeInstanceOf(NicknameError);
    expect(p.signIns).toBe(0);
  });
});
