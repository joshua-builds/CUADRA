import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_QUESTIONS } from '@/features/conversation/engine';
import { step, type ConversationEvent, type Effect } from '@/features/conversation/machine';
import {
  TO_LISTENING,
  exchange,
  initialState,
  listening,
  money,
  question,
  run,
  saidKeys,
  text,
  turn,
  types,
} from './helpers/conversation';

const NOTICE: ConversationEvent = { type: 'TAP_START', ttsAvailable: true };

describe('nothing happens before the first tap', () => {
  const beforeTap: ConversationEvent[] = [
    { type: 'SPEECH_DONE', completed: true },
    { type: 'CONSENT_SAVED' },
    { type: 'MIC_GRANTED' },
    { type: 'TRANSCRIPT', text: 'hola' },
    { type: 'SILENCE_TIMEOUT' },
    { type: 'RESUME' },
    { type: 'CHOOSE_VOICE' },
    { type: 'NOTICE_ACK_TEXT' },
  ];

  it.each(beforeTap.map((e) => [e.type, e] as const))('%s on the first screen does nothing', (_t, event) => {
    expect(step(initialState, event)).toEqual({ state: initialState, effects: [] });
  });

  it('starts with no permission requested and nothing playing', () => {
    expect(initialState.mode).toBe('welcome');
    expect(initialState.consent).toBeNull();
    expect(initialState.micGranted).toBe(false);
  });
});

describe('notice and consent', () => {
  it('the tap starts the spoken notice and nothing else', () => {
    const s = step(initialState, NOTICE);
    expect(s.state.mode).toBe('notice');
    expect(s.effects).toEqual([{ type: 'say', lines: [{ key: 'cuadrito.notice' }] }]);
  });

  it('records consent once the notice was heard to the end, with channel and heard', () => {
    const s = run([NOTICE, { type: 'SPEECH_DONE', completed: true }]);
    expect(s.effects).toContainEqual({ type: 'recordConsent', channel: 'audio', heard: true });
    expect(types(s.effects)).not.toContain('requestMic');
  });

  it('asks for the microphone only after the consent was saved', () => {
    const s = run([NOTICE, { type: 'SPEECH_DONE', completed: true }, { type: 'CONSENT_SAVED' }]);
    const t = types(s.effects);
    expect(t.indexOf('recordConsent')).toBeLessThan(t.indexOf('requestMic'));
    expect(t.filter((x) => x === 'requestMic')).toHaveLength(1);
  });

  it('a notice cut off before the end records nothing and asks for nothing', () => {
    const s = run([NOTICE, { type: 'SPEECH_DONE', completed: false }]);
    expect(s.state.mode).toBe('welcome');
    expect(s.state.consent).toBeNull();
    expect(types(s.effects)).not.toContain('recordConsent');
    expect(types(s.effects)).not.toContain('requestMic');
    expect(s.state.caption).toEqual([{ key: 'cuadrito.notice.interrupted' }]);
  });

  it('a failed consent save never opens the microphone', () => {
    const s = run([NOTICE, { type: 'SPEECH_DONE', completed: true }, { type: 'CONSENT_FAILED' }, { type: 'MIC_GRANTED' }]);
    expect(s.state.mode).toBe('welcome');
    expect(types(s.effects)).not.toContain('requestMic');
    expect(types(s.effects)).not.toContain('startListening');
  });

  it('without a voice, the notice is shown as text and one tap records it as read, not heard', () => {
    const shown = step(initialState, { type: 'TAP_START', ttsAvailable: false });
    expect(shown.effects).toEqual([]);
    expect(shown.state.caption).toEqual([{ key: 'cuadrito.notice' }]);
    const ack = step(shown.state, { type: 'NOTICE_ACK_TEXT' });
    expect(ack.effects).toEqual([{ type: 'recordConsent', channel: 'text', heard: false }]);
  });

  it('nothing is ever captured before consent was saved', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.constantFrom<ConversationEvent>(
            { type: 'TAP_START', ttsAvailable: true },
            { type: 'SPEECH_DONE', completed: false },
            { type: 'MIC_GRANTED' },
            { type: 'MIC_DENIED' },
            { type: 'TRANSCRIPT', text: 'pintar la sala' },
            { type: 'SILENCE_TIMEOUT' },
            { type: 'RESUME' },
            { type: 'CHOOSE_VOICE' },
            { type: 'CONSENT_FAILED' },
          ),
          { maxLength: 20 },
        ),
        (events) => {
          const s = run(events);
          expect(types(s.effects)).not.toContain('startListening');
          expect(types(s.effects)).not.toContain('requestMic');
        },
      ),
    );
  });
});

describe('the microphone', () => {
  it('after permission, Cuadrito greets, asks "¿Qué vamos a hacer?" and says "habla ahora"', () => {
    const s = run(TO_LISTENING.slice(0, 4));
    expect(saidKeys(s.effects).at(-1)).toEqual(['cuadrito.greeting', 'cuadrito.ask.what', 'cuadrito.speakNow']);
  });

  it('opens only when Cuadrito stops talking, with a cue and a silence timer', () => {
    const s = run(TO_LISTENING);
    expect(s.state.mode).toBe('listening');
    expect(s.effects.slice(-3)).toEqual([
      { type: 'cue', cue: 'listening' },
      { type: 'startListening' },
      { type: 'startSilenceTimer', strike: 0 },
    ]);
  });

  it('every time it opens, the line before ends with "habla ahora"', () => {
    const s = run([...TO_LISTENING, ...exchange('pintar la sala', turn({ noted: [text('what', 'pintar la sala')], question: question('amount') }))]);
    const says = saidKeys(s.effects);
    for (const lines of says.slice(1)) expect(lines.at(-1)).toBe('cuadrito.speakNow');
  });

  it('says it stopped listening before anything else', () => {
    const s = step(listening(), { type: 'TRANSCRIPT', text: 'pintar la sala' });
    expect(s.effects.slice(0, 3)).toEqual([{ type: 'stopListening' }, { type: 'clearSilenceTimer' }, { type: 'cue', cue: 'heard' }]);
    expect(s.state.mode).toBe('processing');
  });

  it('voice activity restarts the silence timer', () => {
    expect(step(listening(), { type: 'VOICE_ACTIVITY' }).effects).toEqual([{ type: 'startSilenceTimer', strike: 0 }]);
  });
});

describe('text mode keeps the conversation', () => {
  const withNotes = () =>
    run([...TO_LISTENING, ...exchange('pintar la sala', turn({ noted: [text('what', 'pintar la sala')], question: question('amount') }))]).state;

  it.each([
    ['the microphone is denied', { type: 'MIC_DENIED' } as ConversationEvent, 'mic_denied'],
    ['the browser cannot listen', { type: 'STT_UNAVAILABLE' } as ConversationEvent, 'stt_unavailable'],
  ])('when %s, it switches to text', (_label, event, reason) => {
    const s = run([NOTICE, { type: 'SPEECH_DONE', completed: true }, { type: 'CONSENT_SAVED' }, event, { type: 'SPEECH_DONE', completed: true }]);
    expect(s.state.mode).toBe('text');
    expect(s.state.input).toBe('text');
    expect(s.state.textReason).toBe(reason);
    expect(types(s.effects)).not.toContain('startListening');
  });

  it('a recognition error in the middle keeps every note', () => {
    const before = withNotes();
    const s = run([{ type: 'STT_ERROR' }, { type: 'SPEECH_DONE', completed: true }], before);
    expect(s.state.mode).toBe('text');
    expect(s.state.notes).toEqual(before.notes);
  });

  it('typed answers follow the same path as spoken ones', () => {
    const inText = run([NOTICE, { type: 'SPEECH_DONE', completed: true }, { type: 'CONSENT_SAVED' }, { type: 'MIC_DENIED' }, { type: 'SPEECH_DONE', completed: true }]).state;
    const s = step(inText, { type: 'TEXT_ANSWER', text: 'pintar la sala' });
    expect(s.effects).toEqual([{ type: 'process', utterance: 'pintar la sala' }]);
  });

  it('in text mode Cuadrito never says "habla ahora"', () => {
    const s = run([NOTICE, { type: 'SPEECH_DONE', completed: true }, { type: 'CONSENT_SAVED' }, { type: 'MIC_DENIED' }]);
    expect(saidKeys(s.effects).at(-1)).not.toContain('cuadrito.speakNow');
  });

  it('a failed AI continues by hand, marked as not verified', () => {
    const s = run([{ type: 'TRANSCRIPT', text: 'pintar la sala' }, { type: 'ENGINE_FAILED' }], listening());
    expect(s.state.mode).toBe('speaking');
    expect(s.state.input).toBe('text');
    expect(s.state.unverified).toBe(true);
    expect(saidKeys(s.effects).at(-1)).toEqual(['cuadrito.aiFailed']);
  });
});

describe('silence', () => {
  it('first quiet spell: one calm re-ask, then the microphone opens again', () => {
    const s = step(listening(), { type: 'SILENCE_TIMEOUT' });
    expect(saidKeys(s.effects)).toEqual([['cuadrito.silence.stillThere', 'cuadrito.ask.what', 'cuadrito.speakNow']]);
    expect(s.state.silenceStrikes).toBe(1);
    const reopened = step(s.state, { type: 'SPEECH_DONE', completed: true });
    expect(reopened.effects).toContainEqual({ type: 'startSilenceTimer', strike: 1 });
  });

  it('second quiet spell: offers to type or repeat, and waits', () => {
    const s = run([{ type: 'SILENCE_TIMEOUT' }, { type: 'SPEECH_DONE', completed: true }, { type: 'SILENCE_TIMEOUT' }, { type: 'SPEECH_DONE', completed: true }], listening());
    expect(saidKeys(s.effects).at(-1)).toEqual(['cuadrito.silence.offer']);
    expect(s.state.mode).toBe('paused');
    expect(s.state.silenceStrikes).toBe(2);
  });

  it('never re-asks more than once in a row', () => {
    const s = run([{ type: 'SILENCE_TIMEOUT' }, { type: 'SPEECH_DONE', completed: true }, { type: 'SILENCE_TIMEOUT' }, { type: 'SPEECH_DONE', completed: true }, { type: 'SILENCE_TIMEOUT' }], listening());
    const reasks = saidKeys(s.effects).filter((l) => l.includes('cuadrito.silence.stillThere'));
    expect(reasks).toHaveLength(1);
  });

  it('after the offer, "Escribir" goes to text and "Repetir" asks again', () => {
    const offered = run([{ type: 'SILENCE_TIMEOUT' }, { type: 'SPEECH_DONE', completed: true }, { type: 'SILENCE_TIMEOUT' }, { type: 'SPEECH_DONE', completed: true }], listening()).state;
    expect(step(offered, { type: 'CHOOSE_TYPE' }).state.mode).toBe('text');
    const repeat = step(offered, { type: 'CHOOSE_REPEAT' });
    expect(saidKeys(repeat.effects)).toEqual([['cuadrito.ask.what', 'cuadrito.speakNow']]);
    expect(repeat.state.silenceStrikes).toBe(0);
  });

  it('an empty transcript counts as silence', () => {
    const s = step(listening(), { type: 'TRANSCRIPT', text: '   ' });
    expect(saidKeys(s.effects)[0]).toContain('cuadrito.silence.stillThere');
  });
});

describe('corrections', () => {
  const withPrice = () =>
    run([...exchange('cobro 700 soles', turn({ noted: [money(70_000, '700 soles')], question: question('deadline') }))], listening()).state;

  it('"no, eran 800" reads back the corrected price and asks to confirm', () => {
    const s = step(withPrice(), { type: 'TRANSCRIPT', text: 'no, eran 800' });
    expect(s.state.pending?.value).toEqual({ kind: 'money', minorUnits: 80_000, currency: 'PEN' });
    expect(saidKeys(s.effects).at(-1)).toEqual(['cuadrito.correction.confirm', 'cuadrito.speakNow']);
    // Not saved until confirmed.
    expect(s.state.notes.amount?.value).toEqual({ kind: 'money', minorUnits: 70_000, currency: 'PEN' });
  });

  it('"sí" keeps the correction and carries on with the open question', () => {
    const s = run([{ type: 'TRANSCRIPT', text: 'no, eran 800' }, { type: 'SPEECH_DONE', completed: true }, { type: 'TRANSCRIPT', text: 'sí' }], withPrice());
    expect(s.state.notes.amount?.value).toEqual({ kind: 'money', minorUnits: 80_000, currency: 'PEN' });
    expect(s.state.pending).toBeNull();
    expect(saidKeys(s.effects).at(-1)).toEqual(['cuadrito.correction.kept', 'test.question.deadline', 'cuadrito.speakNow']);
  });

  it('"no" asks for the value again and keeps the old one', () => {
    const s = run([{ type: 'TRANSCRIPT', text: 'no, eran 800' }, { type: 'SPEECH_DONE', completed: true }, { type: 'TRANSCRIPT', text: 'no' }], withPrice());
    expect(saidKeys(s.effects).at(-1)).toEqual(['cuadrito.correction.sayAgain', 'cuadrito.speakNow']);
    expect(s.state.notes.amount?.value).toEqual({ kind: 'money', minorUnits: 70_000, currency: 'PEN' });
  });

  it('a correction does not count as one of the three questions', () => {
    const before = withPrice();
    const s = run([{ type: 'TRANSCRIPT', text: 'no, eran 800' }, { type: 'SPEECH_DONE', completed: true }, { type: 'TRANSCRIPT', text: 'sí' }], before);
    expect(s.state.questionsAsked).toBe(before.questionsAsked);
  });

  it('the corrected value comes only from the person words', () => {
    const s = step(withPrice(), { type: 'TRANSCRIPT', text: 'no, eran ochocientos' });
    // Words are not read as numbers, so nothing is invented: Cuadrito asks again.
    expect(s.state.pending).toBeNull();
  });

  it('slang amounts are read back before being kept', () => {
    const s = run(exchange('cobro 800 lucas', turn({ noted: [money(80_000, '800 lucas', { needsConfirmation: true })], question: question('deadline') })), listening());
    expect(s.state.notes.amount).toBeUndefined();
    expect(s.state.pending?.quote).toBe('800 lucas');
    expect(saidKeys(s.effects).at(-1)).toEqual(['cuadrito.confirmValue', 'cuadrito.speakNow']);
  });
});

describe('repeating what was written down', () => {
  it('"repite" reads back the notes and the open question', () => {
    const s = run([...exchange('pintar la sala', turn({ noted: [text('what', 'pintar la sala')], question: question('amount') })), { type: 'TRANSCRIPT', text: 'repite' }], listening());
    expect(saidKeys(s.effects).at(-1)).toEqual(['cuadrito.notedSoFar', 'test.question.amount', 'cuadrito.speakNow']);
  });

  it('the repeat button does the same at any moment', () => {
    const s = step(listening(), { type: 'REPEAT_NOTES' });
    expect(saidKeys(s.effects).at(-1)?.[0]).toBe('cuadrito.nothingNoted');
  });
});

describe('Cuadrito only writes down what the person said', () => {
  it('drops a price the engine made up', () => {
    const s = run(exchange('pintar la sala', turn({ noted: [money(50_000, '500 soles'), text('what', 'pintar la sala')] })), listening());
    expect(s.state.notes.amount).toBeUndefined();
    expect(s.state.notes.what).toBeDefined();
    expect(s.state.droppedNotes).toBe(1);
  });

  it('drops every unanchored note for any engine output', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100_000 }), fc.integer({ min: 1, max: 100_000 }), (said, invented) => {
        fc.pre(said !== invented);
        const s = run(exchange(`cobro ${said} soles`, turn({ noted: [money(invented * 100, `${invented} soles`)] })), listening());
        expect(s.state.notes.amount).toBeUndefined();
      }),
    );
  });
});

describe('questions', () => {
  it('a rejected subject keeps nothing and asks nothing', () => {
    const s = run(exchange('te presto 500 a 20% diario', turn({ outcome: 'forbidden', noted: [money(50_000, '500')], question: question('deadline') })), listening());
    expect(s.state.stage).toBe('rejected');
    expect(s.state.notes).toEqual({});
    expect(saidKeys(s.effects).at(-1)).toEqual(['cuadrito.reject.forbidden']);
  });

  it('never asks about a field that is already written down', () => {
    const s = run(exchange('pintar la sala por 800 soles', turn({ noted: [money(80_000, '800 soles')], question: question('amount') })), listening());
    expect(s.state.questionsAsked).toBe(0);
    expect(s.state.stage).toBe('summary');
  });

  it('with nothing understood and nothing written, re-asks the same question and does not count it', () => {
    const s = run(exchange('mmm', turn({ question: question('what') })), listening());
    expect(saidKeys(s.effects).at(-1)).toEqual(['cuadrito.didntCatch', 'cuadrito.ask.what', 'cuadrito.speakNow']);
    expect(s.state.questionsAsked).toBe(0);
  });

  /** Engines that always want to ask something, and people who answer anything. */
  const fields = ['what', 'amount', 'deadline', 'place', 'includes', 'excludes', 'buyer', 'stages'];
  const engineTurns = fc.array(
    fc.record({
      noteField: fc.option(fc.constantFrom(...fields), { nil: null }),
      questionField: fc.constantFrom(...fields),
      utterance: fc.constantFrom('pintar la sala', 'el cliente compra', 'no sé', 'repite', 'sí', '800 soles'),
    }),
    { minLength: 1, maxLength: 12 },
  );

  function play(script: Array<{ noteField: string | null; questionField: string; utterance: string }>) {
    let s = listening();
    const allEffects: Effect[] = [];
    for (const item of script) {
      if (s.mode !== 'listening') break;
      const said = step(s, { type: 'TRANSCRIPT', text: item.utterance });
      allEffects.push(...said.effects);
      s = said.state;
      if (s.mode === 'processing') {
        const noted = item.noteField ? [text(item.noteField, item.utterance)] : [];
        const r = step(s, { type: 'ENGINE_RESULT', turn: turn({ noted, question: question(item.questionField) }) });
        allEffects.push(...r.effects);
        s = r.state;
      }
      const done = step(s, { type: 'SPEECH_DONE', completed: true });
      allEffects.push(...done.effects);
      s = done.state;
    }
    return { state: s, effects: allEffects };
  }

  it(`never asks more than ${MAX_QUESTIONS} questions`, () => {
    fc.assert(
      fc.property(engineTurns, (script) => {
        const { state } = play(script);
        expect(state.questionsAsked).toBeLessThanOrEqual(MAX_QUESTIONS);
      }),
    );
  });

  it('never asks two questions in a row without giving something back', () => {
    fc.assert(
      fc.property(engineTurns, (script) => {
        const { effects } = play(script);
        let asked = 0;
        for (const lines of saidKeys(effects)) {
          const asks = lines.findIndex((k) => k.startsWith('test.question.'));
          if (asks === -1) continue;
          asked += 1;
          // Something useful comes before every engine question, in the same turn.
          const before = lines.slice(0, asks);
          expect(before.length).toBeGreaterThan(0);
          expect(
            before.some((k) =>
              ['cuadrito.noted', 'cuadrito.notedSoFar', 'cuadrito.correction.kept', 'cuadrito.silence.stillThere'].includes(k),
            ),
          ).toBe(true);
        }
        return asked >= 0;
      }),
    );
  });

  it('never asks about a field already written down', () => {
    fc.assert(
      fc.property(engineTurns, (script) => {
        let s = listening();
        for (const item of script) {
          if (s.mode !== 'listening') break;
          s = step(s, { type: 'TRANSCRIPT', text: item.utterance }).state;
          if (s.mode === 'processing') {
            const noted = item.noteField ? [text(item.noteField, item.utterance)] : [];
            const before = s;
            s = step(s, { type: 'ENGINE_RESULT', turn: turn({ noted, question: question(item.questionField) }) }).state;
            if (s.questionsAsked > before.questionsAsked) {
              expect(before.notes[item.questionField]).toBeUndefined();
              expect(noted.some((n) => n.field === item.questionField)).toBe(false);
            }
          }
          s = step(s, { type: 'SPEECH_DONE', completed: true }).state;
        }
      }),
    );
  });
});

describe('summary and draft', () => {
  const toSummary = () =>
    run(
      exchange('pintar la sala por 800 soles', turn({ noted: [text('what', 'pintar la sala'), money(80_000, '800 soles')], missing: [{ field: 'deadline', labelKey: 'cuadrito.field.deadline' }] })),
      listening(),
    );

  it('reads back every note, says "no definido" for what is missing, and asks to confirm', () => {
    const s = toSummary();
    expect(s.state.stage).toBe('summary');
    expect(saidKeys(s.effects).at(-1)).toEqual([
      'cuadrito.noted',
      'cuadrito.summary.intro',
      'cuadrito.summary.line',
      'cuadrito.summary.line',
      'cuadrito.summary.missing',
      'cuadrito.summary.ask',
      'cuadrito.speakNow',
    ]);
  });

  it('"sí" produces the draft with the notes and nothing else', () => {
    const s = run([{ type: 'TRANSCRIPT', text: 'sí, está bien' }], toSummary().state);
    const draft = s.effects.find((e) => e.type === 'draftReady');
    expect(draft).toMatchObject({ type: 'draftReady', unverified: false });
    expect(Object.keys((draft as Extract<Effect, { type: 'draftReady' }>).notes).sort()).toEqual(['amount', 'what']);
    expect(s.state.stage).toBe('done');
  });

  it('a correction in the summary is confirmed and the summary is read again', () => {
    const s = run([{ type: 'TRANSCRIPT', text: 'no, eran 900' }, { type: 'SPEECH_DONE', completed: true }, { type: 'TRANSCRIPT', text: 'sí' }], toSummary().state);
    expect(s.state.notes.amount?.value).toEqual({ kind: 'money', minorUnits: 90_000, currency: 'PEN' });
    expect(saidKeys(s.effects).at(-1)?.slice(0, 2)).toEqual(['cuadrito.correction.kept', 'cuadrito.summary.intro']);
    expect(s.state.stage).toBe('summary');
  });

  it('a finished conversation ignores late events', () => {
    const done = run([{ type: 'TRANSCRIPT', text: 'sí' }, { type: 'SPEECH_DONE', completed: true }], toSummary().state).state;
    expect(step(done, { type: 'TRANSCRIPT', text: 'no, eran 5' }).effects).toEqual([]);
    expect(step(done, { type: 'MIC_GRANTED' }).effects).toEqual([]);
  });
});

describe('pause and resume', () => {
  it('pausing stops the voice, the microphone and the timer', () => {
    const s = step(listening(), { type: 'PAUSE' });
    expect(s.state.mode).toBe('paused');
    expect(s.effects).toEqual([{ type: 'stopSpeaking' }, { type: 'stopListening' }, { type: 'clearSilenceTimer' }]);
  });

  it('resuming asks the open question again and says "habla ahora"', () => {
    const s = run([{ type: 'PAUSE' }, { type: 'RESUME' }], listening());
    expect(saidKeys(s.effects).at(-1)).toEqual(['cuadrito.ask.what', 'cuadrito.speakNow']);
  });
});
