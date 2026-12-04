/**
 * Demo data for the emulator.
 *
 * Owner: [A]. Run against the emulator only. It refuses to touch a real project,
 * because seeding production would write fake agreements into other people's
 * evidence.
 *
 *   npm run emulators      # in one terminal
 *   npm run seed           # in another
 *
 * The rules are on while the app runs, so the seed writes with them switched off, the
 * same way the rules tests build their starting state. The data matches the model the
 * rules accept: participants keyed by role, a real hash chain, and an invite whose id is
 * the SHA-256 of its token.
 *
 * The scenarios are chosen to show the states a demo needs to walk through, not to look
 * impressive: one waiting on the counterpart (with a link you can open), one live
 * mid-way through its stages, and one disputed. Every name is a made-up nickname.
 */
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, doc, setDoc, type Firestore } from 'firebase/firestore';
import { generateToken, hashToken, inviteLink } from '../src/features/confirmation/invites';
import { linkEvent } from '../src/features/timeline/chain';

const PROJECT_ID = process.env.VITE_FIREBASE_PROJECT_ID ?? 'cuadra-ai';

if (process.env.VITE_USE_EMULATORS !== 'true') {
  console.error('Refusing to seed: set VITE_USE_EMULATORS=true. This script is emulator only.');
  process.exit(1);
}

const now = Date.now();
const day = 86_400_000;
const stamp = (ms: number) => Timestamp.fromMillis(ms);

const CREATOR = 'demo-maestro'; // the worker, role provider
const CLIENT = 'demo-cliente'; // the client, role client

const sha = (seed: string) => seed.repeat(64).slice(0, 64);

type Kind = 'consent_given' | 'signed' | 'invite_sent' | 'counterpart_confirmed' | 'disputed';

const SUMMARY: Record<Kind, string> = {
  consent_given: 'Aceptó el aviso de datos.',
  signed: 'Confirmó con su huella.',
  invite_sent: 'Se envió el enlace de invitación.',
  counterpart_confirmed: 'La otra parte confirmó con un toque.',
  disputed: 'Se marcó un problema.',
};

/** A real hash chain, built with the same code the app uses, so verifyChain accepts it. */
async function buildChain(agreementId: string, steps: ReadonlyArray<{ kind: Kind; actor: string }>) {
  const events: Array<{ id: string; data: Record<string, unknown> }> = [];
  let previous: { seq: number; hash: string } | null = null;
  let at = now - 3 * day;
  for (const step of steps) {
    at += 60_000;
    const draft = {
      agreementId,
      kind: step.kind,
      summary: SUMMARY[step.kind],
      actorUid: step.actor,
      declaredAt: at,
    };
    const link = await linkEvent(draft, previous);
    events.push({ id: link.hash, data: { ...draft, ...link, certifiedAt: stamp(at) } });
    previous = { seq: link.seq, hash: link.hash };
  }
  return { events, head: previous?.hash ?? null };
}

const participants = (clientUid: string | null, confirmed: boolean) => ({
  provider: {
    uid: CREATOR,
    role: 'provider',
    displayName: 'Rogelio Q.',
    phoneHash: null,
    proofLevel: 'signed',
    confirmedAt: stamp(now - 3 * day),
  },
  client: {
    uid: clientUid,
    role: 'client',
    displayName: 'Sra. Mendoza',
    phoneHash: null,
    proofLevel: 'confirmed',
    confirmedAt: confirmed ? stamp(now - day) : null,
  },
});

const scenarios = [
  {
    id: 'demo-waiting',
    status: 'invited',
    terms: {
      what: 'Pintar la fachada y el zaguán, dos manos de látex',
      amount: { minorUnits: 180_000, currency: 'PEN' },
      deadline: new Date(now + 7 * day).toISOString().slice(0, 10),
      includes: ['pintura', 'mano de obra', 'limpieza'],
      excludes: ['andamios', 'resane de muros'],
      place: 'Comas, Lima',
    },
    steps: ['consent_given', 'signed', 'invite_sent'] as Kind[],
    clientUid: null as string | null,
    confirmed: false,
  },
  {
    id: 'demo-live',
    status: 'active',
    terms: {
      what: 'Instalación eléctrica del segundo piso, 12 puntos',
      amount: { minorUnits: 950_000, currency: 'PEN' },
      deadline: new Date(now + 21 * day).toISOString().slice(0, 10),
      includes: ['cableado', 'tableros', 'pruebas'],
      excludes: ['luminarias', 'obra civil'],
      place: 'San Juan de Lurigancho, Lima',
    },
    steps: ['consent_given', 'signed', 'invite_sent', 'counterpart_confirmed'] as Kind[],
    clientUid: CLIENT as string | null,
    confirmed: true,
  },
  {
    id: 'demo-disputed',
    status: 'disputed',
    terms: {
      what: 'Mudanza de un departamento de tres ambientes',
      amount: { minorUnits: 45_000, currency: 'PEN' },
      deadline: new Date(now - 2 * day).toISOString().slice(0, 10),
      includes: ['camión', 'dos estibadores'],
      excludes: ['embalaje de vajilla'],
      place: 'Surco a Pueblo Libre, Lima',
    },
    steps: ['consent_given', 'signed', 'invite_sent', 'counterpart_confirmed', 'disputed'] as Kind[],
    clientUid: CLIENT as string | null,
    confirmed: true,
  },
] as const;

async function main(): Promise<void> {
  const env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { host: '127.0.0.1', port: 8080 },
  });

  let waitingLink = '';
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;

    await setDoc(doc(db, 'users', CREATOR, 'consents', 'demo-consent'), {
      noticeVersion: 'cuadrito-2026-12-b',
      acceptedAt: stamp(now - 3 * day),
      heard: true,
      channel: 'audio',
      locale: 'es',
    });

    for (const s of scenarios) {
      const { events, head } = await buildChain(
        s.id,
        s.steps.map((kind) => ({ kind, actor: kind === 'counterpart_confirmed' ? CLIENT : CREATOR })),
      );
      const inviteToken = generateToken();
      const inviteHash = await hashToken(inviteToken);

      await setDoc(doc(db, 'agreements', s.id), {
        status: s.status,
        terms: s.terms,
        participants: participants(s.clientUid, s.confirmed),
        participantUids: s.clientUid === null ? [CREATOR] : [CREATOR, s.clientUid],
        contentHash: sha(s.id.slice(-1)),
        chainHead: head,
        declaredAt: now - 3 * day,
        certifiedAt: stamp(now - 3 * day),
        createdBy: CREATOR,
        updatedAt: now,
        consentId: 'demo-consent',
        inviteHash,
      });
      for (const e of events) await setDoc(doc(db, 'agreements', s.id, 'events', e.id), e.data);

      await setDoc(doc(db, 'invites', inviteHash), {
        agreementId: s.id,
        role: 'client',
        expiresAt: stamp(now + 71 * 3_600_000),
        usedAt: s.clientUid === null ? null : stamp(now - day),
        usedBy: s.clientUid,
        createdBy: CREATOR,
        createdAt: stamp(now - 3 * day),
      });
      if (s.clientUid === null) waitingLink = inviteLink('http://localhost:5173', inviteToken);
      console.log(`seeded agreements/${s.id} (${s.status}) with ${events.length} events`);
    }

    // Stages, only for the live agreement. The worker delivers, the client approves and pays.
    const stages = [
      { title: 'Materiales en obra', minorUnits: 300_000, status: 'paid' },
      { title: 'Cableado terminado', minorUnits: 400_000, status: 'delivered' },
      { title: 'Pruebas y entrega', minorUnits: 250_000, status: 'pending' },
    ];
    for (const [index, stage] of stages.entries()) {
      await setDoc(doc(db, 'agreements', 'demo-live', 'stages', `s${index}`), {
        agreementId: 'demo-live',
        order: index,
        title: stage.title,
        amount: { minorUnits: stage.minorUnits, currency: 'PEN' },
        status: stage.status,
        dueDate: null,
        simulatedPaymentRef: stage.status === 'paid' ? `SIM-${index}-${now}` : null,
      });
    }
    console.log('seeded 3 stages for demo-live (payments are simulated, none moves money)');
  });
  await env.cleanup();

  console.log(`\nCounterpart link for demo-waiting (single use): ${waitingLink}`);
  console.log('Done. Open http://127.0.0.1:4000 to inspect the emulator.');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
