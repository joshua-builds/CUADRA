/**
 * In-memory store that stands in for Firestore while the screens are built.
 *
 * Owner: [J]. It plays the server too: it stamps `certifiedAt` when a write
 * lands, the way firestore.rules does with `request.time`. Nothing is persisted.
 * Reloading the page empties it.
 *
 * Two kinds of exports:
 *   - what the feature modules use: currentUser, wait, getAgreement, putAgreement,
 *     listAgreementsFor, onStoreChange, newId, now, subscribeLive and the event log
 *     functions (getEvents, listEventsFor, commitEvent, commitNewAgreement,
 *     onEventsChange).
 *   - what only tests and the future Auth wiring use: setCurrentUser, setClock,
 *     setLatency, seedAgreements, resetStore. They are not part of src/features/api.
 *
 * Stored documents are treated as immutable: writers build a new object and
 * readers get a copy, so a screen can never change the store by mutating what it
 * received.
 */
import { agreementSchema } from '@/shared/schemas';
import type { Agreement, AgreementEvent } from '@/shared/types';

export class NotSignedInError extends Error {
  constructor() {
    super('No user is signed in.');
    this.name = 'NotSignedInError';
  }
}

export interface SessionUser {
  uid: string;
  /** Name shown to the other party. Not a verified legal name. */
  displayName: string;
}

const DEFAULT_LATENCY = { min: 300, max: 800 } as const;

let user: SessionUser | null = null;
let clock: () => number = () => Date.now();
let latency: { min: number; max: number } = { ...DEFAULT_LATENCY };

const agreements = new Map<string, Agreement>();
/** Insertion position, to order agreements created in the same millisecond. */
const insertionOrder = new Map<string, number>();
let insertionCounter = 0;
const changeListeners = new Set<() => void>();
/** Event log per agreement, in seq order. Appended to, never edited. */
const events = new Map<string, AgreementEvent[]>();
const eventListeners = new Map<string, Set<() => void>>();

// ---------- session, clock and latency ----------

/** Sets who is signed in. Real Auth replaces this call later. */
export function setCurrentUser(next: SessionUser | null): void {
  user = next === null ? null : { ...next };
}

export function currentUser(): SessionUser {
  if (user === null) throw new NotSignedInError();
  return { ...user };
}

export function setClock(next: () => number): void {
  clock = next;
}

export function now(): number {
  return clock();
}

/** Simulated network delay in milliseconds. Tests use setLatency(0, 0). */
export function setLatency(min: number, max: number): void {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min) {
    throw new RangeError('Latency needs 0 <= min <= max.');
  }
  latency = { min, max };
}

/** Resolves after the simulated delay. With a delay of 0 it only yields. */
export function wait(): Promise<void> {
  const ms = latency.min + Math.random() * (latency.max - latency.min);
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function newId(): string {
  return `agr_${globalThis.crypto.randomUUID()}`;
}

// ---------- agreements ----------

function notify(): void {
  for (const listener of [...changeListeners]) listener();
}

/** Returns the stored document, which must not be mutated. */
export function getAgreement(id: string): Agreement | undefined {
  return agreements.get(id);
}

/** Validates and stores without announcing. Throws before storing if invalid. */
function storeAgreement(doc: Agreement): void {
  const valid: Agreement = agreementSchema.parse(doc);
  agreements.set(valid.id, valid);
  if (!insertionOrder.has(valid.id)) {
    insertionCounter += 1;
    insertionOrder.set(valid.id, insertionCounter);
  }
}

/** Validates, stores and announces. Throws before storing if the document is invalid. */
export function putAgreement(doc: Agreement): void {
  storeAgreement(doc);
  notify();
}

// ---------- event log ----------

function notifyEvents(agreementId: string): void {
  for (const listener of [...(eventListeners.get(agreementId) ?? [])]) listener();
}

/** The stored events of an agreement, in seq order. Must not be mutated. */
export function getEvents(agreementId: string): readonly AgreementEvent[] {
  return events.get(agreementId) ?? [];
}

/** Copies of the events of an agreement, oldest first. */
export function listEventsFor(agreementId: string): AgreementEvent[] {
  return getEvents(agreementId).map((event) => structuredClone(event));
}

/**
 * Appends one event and moves the agreement's `chainHead` to it, in one step.
 *
 * `expectedHead` is the head the caller built the event on. If another event
 * landed in the meantime the head has moved, nothing is written and the answer
 * is false: the caller rebuilds the event on the new head and tries again. This
 * is what a Firestore transaction on `chainHead` does, and it is what keeps two
 * phones writing at once from forking the chain.
 */
export function commitEvent(event: AgreementEvent, expectedHead: string | null): boolean {
  const doc = agreements.get(event.agreementId);
  if (!doc) throw new Error('Cannot append an event to an agreement that does not exist.');
  if (doc.chainHead !== expectedHead) return false;
  const log = events.get(event.agreementId) ?? [];
  if (event.seq !== log.length + 1 || event.prevHash !== expectedHead) {
    throw new Error('The event does not extend the chain.');
  }
  storeAgreement({ ...doc, chainHead: event.hash, updatedAt: event.certifiedAt ?? doc.updatedAt });
  events.set(event.agreementId, [...log, structuredClone(event)]);
  notify();
  notifyEvents(event.agreementId);
  return true;
}

/**
 * Stores a new agreement together with its first event. Both land or neither
 * does, so the chain always starts at seq 1 with the head pointing at it.
 */
export function commitNewAgreement(doc: Agreement, first: AgreementEvent): void {
  if (agreements.has(doc.id)) throw new Error('The agreement already exists.');
  if (first.agreementId !== doc.id || first.seq !== 1 || first.prevHash !== null) {
    throw new Error('The first event must be seq 1 of this agreement.');
  }
  if (doc.chainHead !== first.hash) throw new Error('The head must point at the first event.');
  storeAgreement(doc);
  events.set(doc.id, [structuredClone(first)]);
  notify();
  notifyEvents(doc.id);
}

/** Calls `listener` after the events of one agreement change. Returns the way to stop. */
export function onEventsChange(agreementId: string, listener: () => void): () => void {
  const set = eventListeners.get(agreementId) ?? new Set<() => void>();
  set.add(listener);
  eventListeners.set(agreementId, set);
  return () => {
    set.delete(listener);
  };
}

/**
 * Live subscription: `deliver(read())` once after the simulated delay, then
 * again after each change announced through `register`. Changes in the same
 * tick are delivered once. Returns the way to stop.
 *
 * A throw inside `deliver` is not caught: it surfaces as an uncaught error so a
 * broken screen is noticed, and it does not stop other listeners.
 */
export function subscribeLive<T>(
  register: (listener: () => void) => () => void,
  read: () => T,
  deliver: (value: T) => void,
): () => void {
  let active = true;
  let ready = false;
  let scheduled = false;
  const emit = () => {
    if (active) deliver(read());
  };

  const stopListening = register(() => {
    // Before the first delivery, a change is already part of it.
    if (!ready || scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      emit();
    });
  });

  void wait().then(() => {
    if (!active) return;
    ready = true;
    emit();
  });

  return () => {
    active = false;
    stopListening();
  };
}

/** Copies of the agreements a user takes part in, newest first. */
export function listAgreementsFor(uid: string): Agreement[] {
  return [...agreements.values()]
    .filter((doc) => doc.participantUids.includes(uid))
    .sort(
      (a, b) =>
        b.declaredAt - a.declaredAt ||
        (insertionOrder.get(b.id) ?? 0) - (insertionOrder.get(a.id) ?? 0),
    )
    .map((doc) => structuredClone(doc));
}

/** Calls `listener` after any change to the store. Returns the way to stop. */
export function onStoreChange(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

// ---------- tests only ----------

/** Loads example agreements. Each one is validated like a real write. */
export function seedAgreements(docs: readonly Agreement[]): void {
  for (const doc of docs) putAgreement(doc);
}

/** Back to an empty store with no user, the real clock and the default delay. */
export function resetStore(): void {
  agreements.clear();
  insertionOrder.clear();
  insertionCounter = 0;
  changeListeners.clear();
  events.clear();
  eventListeners.clear();
  user = null;
  clock = () => Date.now();
  latency = { ...DEFAULT_LATENCY };
}
