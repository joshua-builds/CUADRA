/**
 * Local demonstration store.
 *
 * Owner: [J]. Keeps one session and the agreements of this device in localStorage, so the
 * whole path (talk, review, confirm, invite, counterpart, stages) works on one phone with
 * no Firebase and no network. Nothing here is shared between devices.
 *
 * It is a stand-in, declared as such on the "Acerca de" screen. It never logs: no
 * transcript, amount or name reaches the console (security-privacy.md).
 */
import type { DraftTerms, Money } from '@/shared/types';

const KEY = 'cuadra.demo.v1';

export type DemoStageStatus = 'pending' | 'in_progress' | 'delivered' | 'paid';
export type DemoStatus = 'invited' | 'active' | 'declined' | 'completed';
export type DemoEventKind =
  | 'created'
  | 'creator_confirmed'
  | 'counterpart_confirmed'
  | 'counterpart_declined'
  | 'stage_started'
  | 'stage_delivered'
  | 'stage_paid';

export interface DemoStage {
  order: number;
  amount: Money;
  status: DemoStageStatus;
  /** Always prefixed "SIM-": a simulated payment can never look like a real one. */
  simulatedPaymentRef: string | null;
}

export interface DemoEvent {
  id: string;
  kind: DemoEventKind;
  at: number;
  /** Stage number for stage events, otherwise null. */
  stageOrder: number | null;
}

export interface DemoAgreement {
  id: string;
  token: string;
  creatorName: string;
  terms: DraftTerms;
  unverified: boolean;
  /** Before the creator confirms, the agreement is not listed as invited. */
  creatorConfirmed: boolean;
  status: DemoStatus;
  stages: DemoStage[];
  events: DemoEvent[];
}

interface Data {
  sessionName: string | null;
  agreements: DemoAgreement[];
}

let memory: Data = { sessionName: null, agreements: [] };

function read(): Data {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (raw) return JSON.parse(raw) as Data;
  } catch {
    /* storage blocked or corrupted: fall back to memory */
  }
  return memory;
}

function write(data: Data): void {
  memory = data;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(data));
  } catch {
    /* storage blocked: the memory copy keeps the demo working until reload */
  }
}

/** randomUUID only exists in secure contexts; a phone on http://192.168... has none. */
function rid(prefix: string): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return `${prefix}_${c.randomUUID()}`;
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function event(kind: DemoEventKind, stageOrder: number | null = null): DemoEvent {
  return { id: rid('evt'), kind, at: Date.now(), stageOrder };
}

function update(id: string, change: (a: DemoAgreement) => DemoAgreement): DemoAgreement | undefined {
  const data = read();
  const index = data.agreements.findIndex((a) => a.id === id);
  const current = data.agreements[index];
  if (index < 0 || !current) return undefined;
  const next = change(structuredClone(current));
  const agreements = [...data.agreements];
  agreements[index] = next;
  write({ ...data, agreements });
  return structuredClone(next);
}

// ---------- session ----------

export function getSessionName(): string | null {
  return read().sessionName;
}

export function setSessionName(name: string): void {
  write({ ...read(), sessionName: name });
}

// ---------- agreements ----------

/** Splits the total in two stages, the last one taking the remainder. */
function planStages(amount: Money | null): DemoStage[] {
  if (!amount || amount.minorUnits < 2) {
    return [{ order: 0, amount: amount ?? { minorUnits: 0, currency: 'PEN' }, status: 'pending', simulatedPaymentRef: null }];
  }
  const first = Math.floor(amount.minorUnits / 2);
  return [
    { order: 0, amount: { minorUnits: first, currency: amount.currency }, status: 'pending', simulatedPaymentRef: null },
    { order: 1, amount: { minorUnits: amount.minorUnits - first, currency: amount.currency }, status: 'pending', simulatedPaymentRef: null },
  ];
}

export function createAgreement(terms: DraftTerms, unverified: boolean): DemoAgreement {
  const data = read();
  const agreement: DemoAgreement = {
    id: rid('agr'),
    token: rid('tok').replace(/[^a-zA-Z0-9]/g, ''),
    creatorName: data.sessionName ?? '',
    terms: structuredClone(terms),
    unverified,
    creatorConfirmed: false,
    status: 'invited',
    stages: planStages(terms.amount),
    events: [event('created')],
  };
  write({ ...data, agreements: [agreement, ...data.agreements] });
  return structuredClone(agreement);
}

export function listAgreements(): DemoAgreement[] {
  return [...read().agreements].reverse();
}

export function getAgreement(id: string): DemoAgreement | undefined {
  const found = read().agreements.find((a) => a.id === id);
  return found ? structuredClone(found) : undefined;
}

export function getAgreementByToken(token: string): DemoAgreement | undefined {
  const found = read().agreements.find((a) => a.token === token);
  return found ? structuredClone(found) : undefined;
}

/** Demonstration confirmation: no fingerprint is used or stored. */
export function confirmCreator(id: string): DemoAgreement | undefined {
  return update(id, (a) => ({
    ...a,
    creatorConfirmed: true,
    events: a.events.some((e) => e.kind === 'creator_confirmed') ? a.events : [...a.events, event('creator_confirmed')],
  }));
}

/** One tap from the link. Declining records only "not confirmed", with no reason. */
export function answerFromLink(token: string, agree: boolean): DemoAgreement | undefined {
  const found = getAgreementByToken(token);
  if (!found || found.status !== 'invited') return found;
  return update(found.id, (a) => ({
    ...a,
    status: agree ? 'active' : 'declined',
    events: [...a.events, event(agree ? 'counterpart_confirmed' : 'counterpart_declined')],
  }));
}

/** A stage can move only when every stage before it is paid and the agreement is active. */
export function canAdvance(a: DemoAgreement, order: number): boolean {
  if (a.status !== 'active') return false;
  const stage = a.stages.find((s) => s.order === order);
  if (!stage || stage.status === 'paid') return false;
  return a.stages.filter((s) => s.order < order).every((s) => s.status === 'paid');
}

const NEXT: Record<Exclude<DemoStageStatus, 'paid'>, { to: DemoStageStatus; kind: DemoEventKind }> = {
  pending: { to: 'in_progress', kind: 'stage_started' },
  in_progress: { to: 'delivered', kind: 'stage_delivered' },
  delivered: { to: 'paid', kind: 'stage_paid' },
};

export function advanceStage(id: string, order: number): DemoAgreement | undefined {
  const current = getAgreement(id);
  if (!current || !canAdvance(current, order)) return current;
  return update(id, (a) => {
    const stages = a.stages.map((s) => {
      if (s.order !== order || s.status === 'paid') return s;
      const step = NEXT[s.status];
      const ref = step.to === 'paid' ? `SIM-${Math.random().toString(16).slice(2, 10).toUpperCase()}` : s.simulatedPaymentRef;
      return { ...s, status: step.to, simulatedPaymentRef: ref };
    });
    const before = a.stages.find((s) => s.order === order);
    const kind = before && before.status !== 'paid' ? NEXT[before.status].kind : 'stage_started';
    const allPaid = stages.every((s) => s.status === 'paid');
    return {
      ...a,
      stages,
      status: allPaid ? 'completed' : a.status,
      events: [...a.events, event(kind, order)],
    };
  });
}
