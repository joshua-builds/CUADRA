/**
 * Single-device demo.
 *
 * Owner: [R]. Everything runs in the browser, on the in-memory store
 * (src/features/store/memory.ts): no Firestore, no real WebAuthn, no Gemini. Both people
 * use the same phone; "Ver como la otra persona" switches who is acting.
 *
 * What is simulated, and said so on screen:
 *   - the fingerprint ("Confirmación de demostración"),
 *   - the payments (SIM- references, "Modo demostración"),
 *   - the server: the memory store stamps certifiedAt itself,
 *   - the link: a token kept in memory, so it only works in this tab.
 * Reloading the page starts the demo again from the seeded data.
 */
import QRCode from 'qrcode';
import * as agreements from '@/features/agreements';
import { browserMicrophone, synthesisTts, webSpeechStt } from '@/features/conversation/adapters';
import { createCatalogEngine, type CatalogEngine } from '@/features/conversation/catalogEngine';
import { createConversation, type Conversation } from '@/features/conversation/controller';
import { notesToDraft, type Draft } from '@/features/conversation/draft';
import type { Translate } from '@/features/conversation/script';
import * as stages from '@/features/stages';
import { formatMoney, moneyInWords } from '@/shared/money';
import { getAgreement, putAgreement, setCurrentUser, setLatency } from '@/features/store/memory';
import * as timeline from '@/features/timeline';
import type { Agreement, AgreementEvent, Role, Stage, StageStatus } from '@/shared/types';

export const WORKER = { uid: 'demo-maestro', displayName: 'Rogelio' } as const;
export const CLIENT = { uid: 'demo-cliente', displayName: 'Sra. Mendoza' } as const;

export type Actor = 'worker' | 'client';

let actor: Actor = 'worker';
let ready: Promise<void> | null = null;
let pendingDraft: Draft | null = null;
const tokens = new Map<string, string>();
/** Fixed names for the seeded agreements, so the presenter can open /acuerdo/demo-live directly. */
const aliases = new Map<string, string>();

export function resolveId(idOrAlias: string): string {
  return aliases.get(idOrAlias) ?? idOrAlias;
}

export function actAs(next: Actor): void {
  actor = next;
  setCurrentUser(next === 'worker' ? { ...WORKER } : { ...CLIENT });
}

export function currentActor(): Actor {
  return actor;
}

export function roleOf(a: Actor): Role {
  return a === 'worker' ? 'provider' : 'client';
}

const DEMO_TERMS = {
  what: 'Instalación eléctrica del segundo piso, 12 puntos',
  amount: { minorUnits: 950_000, currency: 'PEN' as const },
  deadline: '2026-12-23',
  includes: ['cableado', 'tableros', 'pruebas'],
  excludes: ['luminarias', 'obra civil'],
  place: 'San Juan de Lurigancho',
};

const WAITING_TERMS = {
  what: 'Pintar la fachada y el zaguán, dos manos de látex',
  amount: { minorUnits: 180_000, currency: 'PEN' as const },
  deadline: '2026-12-11',
  includes: ['pintura', 'mano de obra', 'limpieza'],
  excludes: ['andamios'],
  place: 'Comas',
};

/** Draft -> signed: the steps the conversation stands for, each one with its event. */
async function signAsWorker(id: string): Promise<void> {
  actAs('worker');
  await agreements.transition(id, 'draft', 'consented');
  await agreements.transition(id, 'consented', 'recorded');
  await agreements.transition(id, 'recorded', 'in_review');
  await agreements.transition(id, 'in_review', 'signed');
  const doc = getAgreement(id);
  if (doc) {
    putAgreement({
      ...doc,
      participants: {
        ...doc.participants,
        provider: { ...doc.participants.provider, proofLevel: 'signed', confirmedAt: Date.now() },
      },
    });
  }
}

/** The link turns the visitor into the client: same fields the rules allow in a real join. */
function join(id: string): void {
  const doc = getAgreement(id);
  if (!doc || doc.participantUids.includes(CLIENT.uid)) return;
  putAgreement({
    ...doc,
    participantUids: [...doc.participantUids, CLIENT.uid],
    participants: { ...doc.participants, client: { ...doc.participants.client, uid: CLIENT.uid } },
  });
}

async function seed(): Promise<void> {
  setLatency(0, 0);
  actAs('worker');

  // 1. Advanced: active, one stage paid, one delivered, one pending.
  const live = await agreements.create({ terms: DEMO_TERMS, creatorRole: 'provider', counterpartName: CLIENT.displayName });
  aliases.set('demo-live', live.id);
  await stages.planStages(live.id, [
    { title: 'Materiales en obra', amount: { minorUnits: 300_000, currency: 'PEN' }, dueDate: null },
    { title: 'Cableado terminado', amount: { minorUnits: 400_000, currency: 'PEN' }, dueDate: null },
    { title: 'Pruebas y entrega', amount: { minorUnits: 250_000, currency: 'PEN' }, dueDate: null },
  ]);
  await signAsWorker(live.id);
  await agreements.transition(live.id, 'signed', 'invited');
  join(live.id);
  await confirmAs(live.id);
  const [s0, s1] = await readStages(live.id);
  if (s0 && s1) {
    await finishStage(s0.id, s0.status);
    await approveStage(s0.id);
    const again = (await readStages(live.id))[1];
    if (again) await finishStage(again.id, again.status);
  }

  // 2. New: signed and invited, waiting for the other person.
  actAs('worker');
  const waiting = await agreements.create({ terms: WAITING_TERMS, creatorRole: 'provider', counterpartName: CLIENT.displayName });
  await stages.planStages(waiting.id, [{ title: 'Todo el trabajo', amount: WAITING_TERMS.amount, dueDate: null }]);
  await signAsWorker(waiting.id);
  await agreements.transition(waiting.id, 'signed', 'invited');
  tokens.set('demo-fachada', waiting.id);
  aliases.set('demo-fachada', waiting.id);

  actAs('worker');
}

/** Loads the demo data once per page load. */
export function ensureDemo(): Promise<void> {
  ready ??= seed();
  return ready;
}

// ---------------------------------------------------------------- conversation

export interface StartTalkOptions {
  locale: 'es' | 'en';
  t: Translate;
  /** Spanish, always: the sealed text of the record is in Spanish. */
  tEs: Translate;
  onDraft(draft: Draft): void;
}

/** "Habla con Cuadrito" with the browser's voice in and out, and the catalog engine. */
export function startTalk(options: StartTalkOptions): { conversation: Conversation; engine: CatalogEngine } {
  const lang = options.locale === 'en' ? 'en-US' : 'es-PE';
  const engine = createCatalogEngine();
  const esT: Translate = options.tEs;
  const conversation = createConversation({
    stt: webSpeechStt(lang),
    tts: synthesisTts(lang),
    mic: browserMicrophone(),
    engine,
    t: options.t,
    locale: options.locale,
    // In this demo consent lives in memory with the rest. The real flow stores it in
    // Firestore with its version (src/features/consent).
    recordConsent: async () => undefined,
    onDraft: ({ notes, unverified }) => {
      options.onDraft(notesToDraft(notes, { category: engine.category(), tEs: esT, unverified }));
    },
  });
  return { conversation, engine };
}

export function setPendingDraft(draft: Draft | null): void {
  pendingDraft = draft;
}

export function getPendingDraft(): Draft | null {
  return pendingDraft;
}

// ---------------------------------------------------------------- agreement lifecycle

/**
 * The worker confirms the draft (demo confirmation, not a real fingerprint). The whole
 * amount becomes one stage: the person never said how to split it, and Cuadrito does
 * not invent a split.
 */
export async function confirmDraft(draft: Draft, counterpartName: string): Promise<Agreement> {
  await ensureDemo();
  actAs('worker');
  const created = await agreements.create({ terms: draft.terms, creatorRole: 'provider', counterpartName });
  if (draft.terms.amount) {
    await stages.planStages(created.id, [{ title: 'Todo el trabajo', amount: draft.terms.amount, dueDate: null }]);
  }
  await signAsWorker(created.id);
  return (await agreements.get(created.id)) as Agreement;
}

/** signed -> invited, and a token for the link. Returns the token. */
export async function invite(idOrAlias: string): Promise<string> {
  const id = resolveId(idOrAlias);
  actAs('worker');
  const doc = await agreements.get(id);
  if (doc?.status === 'signed') await agreements.transition(id, 'signed', 'invited');
  const existing = [...tokens.entries()].find(([, v]) => v === id)?.[0];
  if (existing) return existing;
  const token = `demo-${id.slice(-8)}`;
  tokens.set(token, id);
  return token;
}

export function agreementForToken(token: string): string | null {
  return tokens.get(token) ?? null;
}

/** The client opens the link: joins and can read. */
export async function openAsClient(token: string): Promise<Agreement | null> {
  await ensureDemo();
  const id = agreementForToken(token);
  if (!id) return null;
  join(id);
  actAs('client');
  return agreements.get(id);
}

/** "Sí, estoy de acuerdo": one tap, proof level "confirmed". */
export async function confirmAs(id: string): Promise<void> {
  actAs('client');
  await agreements.transition(id, 'invited', 'active');
  const doc = getAgreement(id);
  if (doc) {
    putAgreement({
      ...doc,
      participants: { ...doc.participants, client: { ...doc.participants.client, proofLevel: 'confirmed', confirmedAt: Date.now() } },
    });
  }
}

/** "No quiero confirmar": recorded as evidence, no reason asked. */
export async function declineAs(id: string): Promise<void> {
  actAs('client');
  await agreements.transition(id, 'invited', 'declined');
}

export async function readStages(id: string): Promise<Stage[]> {
  return new Promise((resolve) => {
    let stop: (() => void) | null = null;
    stop = stages.subscribe(id, (list) => {
      resolve([...list]);
      queueMicrotask(() => stop?.());
    });
  });
}

/** "Ya terminé": the worker delivers the stage. */
export async function finishStage(stageId: string, from: StageStatus): Promise<void> {
  actAs('worker');
  if (from === 'pending') {
    await stages.setStatus(stageId, 'pending', 'in_progress', 'provider');
    await stages.setStatus(stageId, 'in_progress', 'delivered', 'provider');
  } else if (from === 'in_progress') {
    await stages.setStatus(stageId, 'in_progress', 'delivered', 'provider');
  }
}

/** "Aprobar": the client approves and the payment is simulated. Returns the SIM- reference. */
export async function approveStage(stageId: string): Promise<string> {
  actAs('client');
  return stages.simulatePayment(stageId, 'client');
}

export function watchAgreement(id: string, onChange: (a: Agreement | null) => void): () => void {
  const me = actor === 'worker' ? WORKER : CLIENT;
  return agreements.subscribeToMine(me.uid, (list) => onChange(list.find((a) => a.id === id) ?? null));
}

export function watchStages(id: string, onChange: (s: readonly Stage[]) => void): () => void {
  return stages.subscribe(id, onChange);
}

export function watchEvents(id: string, onChange: (e: readonly AgreementEvent[]) => void): () => void {
  return timeline.subscribe(id, onChange);
}

export function listMine(onChange: (list: readonly Agreement[]) => void): () => void {
  actAs('worker');
  return agreements.subscribeToMine(WORKER.uid, onChange);
}

// ---------------------------------------------------------------- small helpers for screens

/** True when the phone can speak. Without it the notice is shown as text with one button. */
export function voiceAvailable(): boolean {
  return typeof globalThis.speechSynthesis !== 'undefined';
}

/** The link as a QR code, as SVG markup. Generated on the device. */
export function qrSvg(text: string): Promise<string> {
  return QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
}

/** "3F9A 2C1B": the start of the integrity seal, to compare between two phones. */
export function sealShort(contentHash: string): string {
  const s = contentHash.slice(0, 8).toUpperCase();
  return `${s.slice(0, 4)} ${s.slice(4)}`;
}
/** An amount in digits and in words, for the words the screen reads aloud. */
export function moneyText(m: { minorUnits: number; currency: 'PEN' | 'USD' }): { amount: string; words: string } {
  return { amount: formatMoney(m), words: moneyInWords(m) };
}
