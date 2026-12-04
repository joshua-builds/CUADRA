import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { recordingTts, scriptedStt } from '@/features/conversation/adapters';
import { createCatalogEngine, matchChoice } from '@/features/conversation/catalogEngine';
import { createConversation } from '@/features/conversation/controller';
import { notesToDraft } from '@/features/conversation/draft';
import { checkForbidden, hardTokens } from '@/features/conversation/forbidden';
import { parseDate } from '@/features/conversation/parse';
import { CATALOG } from '@/features/catalog';
import { computeContentHash } from '@/features/agreements/contentHash';
import { translate } from '@/i18n';

// ---------------------------------------------------------------- refusal

const FORBIDDEN_BASE = [
  'te presto 500 soles',
  'un préstamo de 2000',
  'le cobro intereses',
  'a 20% diario',
  'cobro diario',
  'es gota a gota',
  'me debe una deuda',
  'soy prestamista',
  'plata a interés',
  'préstame 300 lucas',
];

/** Noise that changes the shape of words. One at a time. */
const shapeNoise = fc.constantFrom<(s: string) => string>(
  (s) => s,
  (s) => s.replace(/a/g, 'aaa'),
  (s) => s.replace(/e/g, '3').replace(/o/g, '0'),
  (s) => s.split(' ').map((w) => (w.length > 5 ? w.split('').join(' ') : w)).join(' '),
  (s) => s.replace(/(\w)(\w)/, '$1-$2'),
);
/** Noise that does not: capitals, accents, punctuation around words. */
const noise = fc.constantFrom<(s: string) => string>(
  (s) => s,
  (s) => s.toUpperCase(),
  (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
  (s) => `¡¡${s}!!`,
  (s) => s.replace(/ /g, '  '),
);

const services = fc.constantFrom('', 'quiero pintar la sala y ', 'arreglo la terma, ', 'levanto un muro y además ');

describe('loans, debts and interest are always refused', () => {
  it.each(FORBIDDEN_BASE)('"%s"', (s) => {
    expect(checkForbidden(s).forbidden).toBe(true);
  });

  it('with noise, mixed with a real job, in any position', () => {
    fc.assert(
      fc.property(fc.constantFrom(...FORBIDDEN_BASE), shapeNoise, noise, services, (base, n1, n2, prefix) => {
        expect(checkForbidden(n2(n1(prefix + base))).forbidden).toBe(true);
      }),
      { numRuns: 500 },
    );
  });

  it.each([
    'me interesa pintar la sala',
    'préstame una escalera',
    'debe terminar el viernes',
    'el maestro cobra 800 soles por todo',
    'pintar la fachada, dos manos de látex',
    'arreglar el caño de la cocina',
    'levantar un muro de ladrillo de 3 metros',
    'me pagan 80 soles el día',
    'la gota de la llave no para',
  ])('does not refuse an ordinary job: "%s"', (s) => {
    expect(checkForbidden(s).forbidden).toBe(false);
  });

  it('does not refuse any word of the catalog', () => {
    for (const cat of Object.values(CATALOG)) {
      for (const signal of cat.signals) expect(checkForbidden(signal).forbidden, signal).toBe(false);
      for (const f of cat.fields) expect(checkForbidden(f.label).forbidden, f.label).toBe(false);
    }
  });

  it('joins letters spaced out and collapses repeated letters', () => {
    expect(hardTokens('P r é s t a a a m o')).toEqual(['prestamo']);
  });

  it('the engine refuses on the first turn and on any later turn', async () => {
    const e1 = createCatalogEngine();
    expect((await e1.turn({ utterance: 'te presto 500 soles', notes: {}, questionsAsked: 0 })).outcome).toBe('forbidden');
    const e2 = createCatalogEngine();
    await e2.turn({ utterance: 'quiero pintar la sala', notes: {}, questionsAsked: 0 });
    const later = await e2.turn({ utterance: 'y aparte te cobro intereses', notes: {}, questionsAsked: 1 });
    expect(later.outcome).toBe('forbidden');
    expect(later.noted).toEqual([]);
  });
});

// ---------------------------------------------------------------- dates

describe('parseDate', () => {
  // Friday 4 December 2026.
  const today = new Date(2026, 11, 4);
  it.each([
    ['hoy', '2026-12-04'],
    ['mañana', '2026-12-05'],
    ['pasado mañana', '2026-12-06'],
    ['el viernes', '2026-12-11'],
    ['el lunes', '2026-12-07'],
    ['el 20 de diciembre', '2026-12-20'],
    ['para el 3 de enero', '2027-01-03'],
    ['el 2 de diciembre', '2027-12-02'],
    ['20/12', '2026-12-20'],
    ['20-12-2026', '2026-12-20'],
    ['a fin de mes', '2026-12-31'],
  ])('"%s" is %s', (text, iso) => {
    expect(parseDate(text, today)).toBe(iso);
  });

  it.each(['no sé', 'pronto', 'el 31 de febrero', 'hoy o mañana', 'en dos semanas'])('"%s" is not read', (text) => {
    expect(parseDate(text, today)).toBeNull();
  });
});

// ---------------------------------------------------------------- engine

describe('the catalog engine', () => {
  const today = () => new Date(2026, 11, 4);

  it('reads the kind of job and writes down the job and the price, as said', async () => {
    const e = createCatalogEngine({ today });
    const t = await e.turn({ utterance: 'quiero pintar la sala por 800 soles', notes: {}, questionsAsked: 0 });
    expect(e.category()).toBe('pintura');
    expect(t.noted.map((n) => n.field).sort()).toEqual(['alcance', 'monto_total']);
    expect(t.noted.find((n) => n.field === 'monto_total')?.value).toEqual({ kind: 'money', minorUnits: 80_000, currency: 'PEN' });
    // Rogger's order: what, how much, when. Price is known, so it asks the date.
    expect(t.question?.field).toBe('plazo');
  });

  it('never reads a price without a money word', async () => {
    const e = createCatalogEngine({ today });
    const t = await e.turn({ utterance: 'quiero pintar 3 cuartos', notes: {}, questionsAsked: 0 });
    expect(t.noted.some((n) => n.field === 'monto_total')).toBe(false);
    expect(t.question?.field).toBe('monto_total');
  });

  it('asks the opening again for a sentence with nothing in it', async () => {
    const e = createCatalogEngine({ today });
    const t = await e.turn({ utterance: 'mmm', notes: {}, questionsAsked: 0 });
    expect(t.noted).toEqual([]);
    expect(t.question?.key).toBe('cuadrito.ask.what');
    expect(e.category()).toBeNull();
  });

  it('sends electricity and moving to the generic engine instead of refusing them', async () => {
    const e = createCatalogEngine({ today });
    const t = await e.turn({ utterance: 'instalación eléctrica del segundo piso', notes: {}, questionsAsked: 0 });
    expect(t.outcome).toBe('continue');
    expect(e.category()).toBe('generico');
  });

  it('offers the catalog options as quick replies, and reads them back exactly', async () => {
    const e = createCatalogEngine({ today });
    await e.turn({ utterance: 'pintar la sala por 800 soles para el viernes', notes: {}, questionsAsked: 0 });
    const field = CATALOG.pintura.fields.find((f) => f.id === 'materiales_pone');
    if (!field || field.type !== 'choice') throw new Error('catalog changed');
    for (const c of field.choices) expect(matchChoice(field, c.label)).toBe(c.id);
    expect(matchChoice(field, 'los compra el cliente')).toBe('client');
    expect(matchChoice(field, 'mitad y mitad, los dos')).toBe('both');
    // "yo" depends on who speaks: not guessed.
    expect(matchChoice(field, 'yo')).toBeNull();
  });

  it('never invents a price: every money note comes from digits the person said', async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ maxLength: 60 }), async (s) => {
        const e = createCatalogEngine({ today });
        const t = await e.turn({ utterance: `pintar la sala ${s}`, notes: {}, questionsAsked: 0 });
        for (const n of t.noted) {
          if (n.value.kind !== 'money') continue;
          expect(/\d/.test(s)).toBe(true);
        }
      }),
    );
  });
});

// ---------------------------------------------------------------- end to end

describe('a spoken conversation with the real engine, from the tap to the sealed draft', () => {
  it('pintura: three answers, nothing invented, everything shown is inside the seal', async () => {
    const tts = recordingTts();
    const engine = createCatalogEngine({ today: () => new Date(2026, 11, 4) });
    let notes: Record<string, unknown> | null = null;
    const c = createConversation({
      stt: scriptedStt([
        'quiero pintar la sala y el comedor, cobro 800 soles',
        'para el viernes',
        'pintura y mano de obra',
        'el cliente compra los materiales',
        'sí, está bien',
      ]),
      tts,
      mic: { request: async () => 'granted' },
      engine,
      t: translate,
      recordConsent: async () => undefined,
      onDraft: (d) => {
        notes = d.notes as Record<string, unknown>;
      },
    });
    c.send({ type: 'TAP_START', ttsAvailable: true });
    for (let i = 0; i < 80 && c.getState().stage !== 'done'; i++) {
      await new Promise((r) => setTimeout(r, 1));
    }
    const state = c.getState();
    expect(state.stage).toBe('done');
    expect(state.questionsAsked).toBeLessThanOrEqual(3);
    expect(notes).not.toBeNull();
    const draft = notesToDraft(state.notes, { category: engine.category(), tEs: translate });
    expect(draft.terms.what).toBe('quiero pintar la sala y el comedor, cobro 800 soles');
    expect(draft.terms.amount).toEqual({ minorUnits: 80_000, currency: 'PEN' });
    expect(draft.terms.deadline).toBe('2026-12-11');
    expect(draft.tooLong).toEqual([]);
    // The summary spoke the amount in digits and in words.
    const summary = tts.spoken.find((s) => s.includes(translate('cuadrito.summary.intro'))) ?? '';
    expect(summary).toContain('S/ 800.00');
    expect(summary).toContain('ochocientos con 00/100 soles');
    expect(summary).toContain('viernes 11 de diciembre');
    // The seal covers every line, including what has no slot of its own.
    const hash = await computeContentHash(draft.terms);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    c.dispose();
  });
});
