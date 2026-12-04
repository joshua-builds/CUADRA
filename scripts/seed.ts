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
 * The scenarios are chosen to show the states a demo needs to walk through, not
 * to look impressive: one waiting on the counterpart, one live mid-way through
 * its stages, and one disputed.
 */
import { initializeApp } from 'firebase/app';
import { connectFirestoreEmulator, doc, getFirestore, setDoc } from 'firebase/firestore';

const PROJECT_ID = process.env.VITE_FIREBASE_PROJECT_ID ?? 'cuadra-ai';

if (process.env.VITE_USE_EMULATORS !== 'true') {
  console.error('Refusing to seed: set VITE_USE_EMULATORS=true. This script is emulator only.');
  process.exit(1);
}

const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'emulator' });
const db = getFirestore(app);
connectFirestoreEmulator(db, '127.0.0.1', 8080);

const now = Date.now();
const day = 86_400_000;
const sha = (seed: string) => seed.repeat(64).slice(0, 64);

const CREATOR = 'demo-maestro';
const CLIENT = 'demo-cliente';

// participantUids is a readonly tuple per agreement, so the compiler narrows includes to the creator only.
const hasClient = (uids: readonly string[]): boolean => uids.includes(CLIENT);

const agreements = [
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
    participantUids: [CREATOR],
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
    participantUids: [CREATOR, CLIENT],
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
    participantUids: [CREATOR, CLIENT],
  },
] as const;

async function main(): Promise<void> {
  for (const a of agreements) {
    await setDoc(doc(db, 'agreements', a.id), {
      ...a,
      participants: [
        {
          uid: CREATOR,
          role: 'provider',
          displayName: 'Rogelio Q.',
          phoneHash: null,
          proofLevel: 'signed',
          confirmedAt: now - day,
        },
        {
          uid: hasClient(a.participantUids) ? CLIENT : null,
          role: 'client',
          displayName: 'Sra. Mendoza',
          phoneHash: null,
          proofLevel: 'confirmed',
          confirmedAt: hasClient(a.participantUids) ? now - day : null,
        },
      ],
      contentHash: sha(a.id.slice(-1)),
      chainHead: null,
      declaredAt: now - 2 * day,
      certifiedAt: now - 2 * day,
      createdBy: CREATOR,
      updatedAt: now,
    });

    console.log(`seeded agreements/${a.id} (${a.status})`);
  }

  // Stages, only for the live agreement.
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

  console.log('seeded 3 stages for demo-live');
  console.log('\nDone. Open http://127.0.0.1:4000 to inspect the emulator.');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});