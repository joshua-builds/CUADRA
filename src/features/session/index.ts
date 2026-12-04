/**
 * The person's session: anonymous, with a nickname.
 *
 * Owner: [R]. Spec: .kiro/specs/cuadrito-voz/ and seguridad-flujo-voz (SEG-1, SEG-9).
 *
 * No sign-up wall. Firebase Anonymous Auth gives the device a uid, and the person chooses
 * a name or nickname. Nothing else is asked: no DNI, no phone, no address. A nickname that
 * looks like a document or phone number is refused, because people type what they are used
 * to typing in forms.
 *
 * An anonymous account is lost if the browser data is cleared. That is declared in the
 * README and on the "Acerca de" screen.
 *
 * Extension point (open decision D3): a phone login can be added as another
 * `SessionProvider` without changing the rules, which only look at the uid.
 */
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, type Firestore } from 'firebase/firestore';

export const NICKNAME_MAX = 120;

export type NicknameCheck =
  | { ok: true; value: string }
  | { ok: false; reason: 'empty' | 'too_long' | 'looks_like_number' };

/** i18n key of the message for each refusal. */
export const NICKNAME_MESSAGE: Record<Exclude<NicknameCheck, { ok: true }>['reason'], string> = {
  empty: 'session.nickname.empty',
  too_long: 'session.nickname.tooLong',
  looks_like_number: 'session.nickname.looksLikeNumber',
};

export function checkNickname(raw: string): NicknameCheck {
  const value = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (value.length === 0) return { ok: false, reason: 'empty' };
  if (value.length > NICKNAME_MAX) return { ok: false, reason: 'too_long' };
  // 7 or more digits, with or without spaces: a DNI (8), a mobile (9), a landline.
  if ((value.match(/\d/g) ?? []).length >= 7) return { ok: false, reason: 'looks_like_number' };
  return { ok: true, value };
}

/** How a session is obtained. Today only anonymous; a phone provider can be added (D3). */
export interface SessionProvider {
  readonly kind: 'anonymous';
  currentUid(): string | null;
  signIn(): Promise<string>;
}

export interface SessionContext {
  db: Firestore;
  provider: SessionProvider;
}

export interface Session {
  uid: string;
  displayName: string;
  provider: SessionProvider['kind'];
}

export class NicknameError extends Error {
  constructor(readonly reason: Exclude<NicknameCheck, { ok: true }>['reason']) {
    super(`Invalid nickname: ${reason}`);
    this.name = 'NicknameError';
  }
}

/**
 * Signs in if needed and stores the nickname under users/{uid}. Calling it again with a new
 * nickname renames the person; it never creates a second account.
 */
export async function startSession(ctx: SessionContext, nickname: string): Promise<Session> {
  const check = checkNickname(nickname);
  if (!check.ok) throw new NicknameError(check.reason);
  const uid = ctx.provider.currentUid() ?? (await ctx.provider.signIn());
  const ref = doc(ctx.db, 'users', uid);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    await updateDoc(ref, { displayName: check.value });
  } else {
    await setDoc(ref, { uid, displayName: check.value, createdAt: serverTimestamp() });
  }
  return { uid, displayName: check.value, provider: ctx.provider.kind };
}

/** The production provider, built on Firebase Anonymous Auth. Loaded on demand. */
export async function anonymousProvider(): Promise<SessionProvider> {
  const { auth } = await import('@/lib/firebase');
  const { signInAnonymously } = await import('firebase/auth');
  return {
    kind: 'anonymous',
    currentUid: () => auth.currentUser?.uid ?? null,
    signIn: async () => (await signInAnonymously(auth)).user.uid,
  };
}
