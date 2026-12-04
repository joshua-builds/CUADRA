import { useEffect, useRef, useState } from 'react';
import AppShell from '@/components/AppShell';
import { Link, useNavigate } from 'react-router-dom';
import BigButton from '@/components/BigButton';
import Cuadrito from '@/components/Cuadrito';
import {
  adapters,
  createCatalogEngine,
  createConversation,
  initialState,
  notesToDraft,
  type Conversation,
  type ConversationEvent,
  type ConversationState,
} from '@/features/conversation';
import { createAgreement } from '@/features/demo/store';
import { useTranslation } from '@/i18n';
import es from '@/i18n/es.json';

/**
 * NewRecord screen: "Habla con Cuadrito".
 *
 * The first tap starts the spoken notice, because browsers only allow voice after a
 * gesture. Nothing is requested before it. The microphone is asked for only after the
 * notice played to the end (the conversation machine enforces this), and the camera is
 * never asked for. Without voice or microphone the same conversation continues as text.
 *
 * Owner: [J]. Demonstration build: consent is not stored, nothing leaves this device
 * except the browser's own speech recognition.
 */

/** Spanish is the language of the record, whatever language the screen is in. */
const tEs = (key: string, vars?: Record<string, string | number>): string => {
  const raw = (es as Record<string, string>)[key] ?? key;
  return vars ? raw.replace(/\{(\w+)\}/g, (m, name: string) => String(vars[name] ?? m)) : raw;
};

const RING: Record<string, string> = {
  listening: 'from-[#22c55e] to-[#15803d] shadow-[0_0_40px_rgba(34,197,94,0.55)]',
  processing: 'from-[#5f9ea0] to-[#2c474a] shadow-[0_0_30px_rgba(95,158,160,0.4)]',
  speaking: 'from-[#0d7a6f] to-[#005a5b] shadow-[0_0_40px_rgba(13,122,111,0.55)]',
  paused: 'from-[#9bb5b3] to-[#6f8f8d]',
};

const STATE_KEY: Record<string, string> = {
  listening: 'cuadrito.state.listening',
  processing: 'cuadrito.state.processing',
  speaking: 'cuadrito.state.speaking',
  paused: 'cuadrito.state.paused',
};

/** Why the microphone is not working here, so the person (or the demo) knows what to fix. */
function micReason(): string {
  if (typeof window !== 'undefined' && !window.isSecureContext) return 'demo.mic.why.insecure';
  const g = globalThis as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  if (!g.SpeechRecognition && !g.webkitSpeechRecognition) return 'demo.mic.why.unsupported';
  return 'demo.mic.why.blocked';
}

export default function NewRecord() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const [state, setState] = useState<ConversationState>(initialState);
  const [level, setLevel] = useState(0);
  const [text, setText] = useState('');
  const convo = useRef<Conversation | null>(null);

  useEffect(() => {
    const lang = locale === 'en' ? 'en-US' : 'es-PE';
    const engine = createCatalogEngine();
    const conversation = createConversation({
      stt: adapters.webSpeechStt(lang),
      tts: adapters.synthesisTts(lang),
      mic: adapters.browserMicrophone(),
      engine,
      locale,
      t,
      recordConsent: () => Promise.resolve(),
      onDraft: ({ notes, unverified }) => {
        const draft = notesToDraft(notes, { category: engine.category(), tEs, unverified });
        const created = createAgreement(draft.terms, draft.unverified);
        navigate(`/nuevo/${created.id}/revisar`);
      },
    });
    convo.current = conversation;
    setState(conversation.getState());
    const stopState = conversation.subscribe(setState);
    const stopLevel = conversation.subscribeLevel(setLevel);
    return () => {
      stopState();
      stopLevel();
      conversation.dispose();
      convo.current = null;
    };
  }, [locale, navigate, t]);

  const send = (event: ConversationEvent) => convo.current?.send(event);
  const caption = convo.current?.getCaption() ?? [];

  // Safety net: some browsers never report that a spoken line ended, which would leave the
  // conversation waiting forever. Only after consent was saved (consent depends on the
  // notice really being heard, so that one is never skipped), and with time proportional
  // to the length of the line so a long summary is not cut off.
  useEffect(() => {
    if (state.mode !== 'speaking' || state.consent === null) return;
    const chars = (convo.current?.getCaption() ?? []).join(' ').length;
    const id = window.setTimeout(
      () => convo.current?.send({ type: 'SPEECH_DONE', completed: true }),
      5000 + chars * 90,
    );
    return () => window.clearTimeout(id);
  }, [state.mode, state.caption, state.consent]);
  const { mode } = state;
  const ttsAvailable = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const showMic = mode in RING;

  const submitText = () => {
    const value = text.trim();
    if (value === '') return;
    send({ type: 'TEXT_ANSWER', text: value });
    setText('');
  };

  return (
    <AppShell gap={5}>
      <p role="note" className="rounded-full bg-amber-100 px-4 py-2 text-center text-sm font-bold text-amber-900">
        {t('constancia.demo')}
      </p>

      <div className="flex flex-col items-center gap-3">
        <Cuadrito size={104} mood={mode === 'listening' ? 'listening' : mode === 'speaking' ? 'speaking' : 'idle'} />
        {caption.length > 0 ? (
          <div className="glass-panel flex w-full flex-col gap-2 rounded-xl2 p-4" aria-live="polite">
            {caption.map((line, i) => (
              <p key={i} className="text-lg font-semibold leading-snug text-ink">
                {line}
              </p>
            ))}
          </div>
        ) : null}
      </div>

      {mode === 'welcome' ? (
        <BigButton onClick={() => send({ type: 'TAP_START', ttsAvailable })}>{t('cuadrito.welcome.tap')}</BigButton>
      ) : null}

      {mode === 'notice' ? (
        <BigButton variant="secondary" onClick={() => send({ type: 'NOTICE_ACK_TEXT' })}>
          {t('cuadrito.notice.ack')}
        </BigButton>
      ) : null}

      {showMic ? (
        <div className="flex flex-col items-center gap-3 py-2" aria-live="polite">
          <div className="relative grid h-36 w-36 place-items-center">
            {mode === 'listening' ? (
              <span aria-hidden="true" className="absolute inset-0 rounded-full bg-ok/30 motion-safe:animate-ping" />
            ) : null}
            <div
              className={['relative grid h-32 w-32 place-items-center rounded-full bg-gradient-to-b text-white transition-transform', RING[mode]].join(' ')}
              style={mode === 'listening' ? { transform: `scale(${1 + Math.min(level, 1) * 0.18})` } : undefined}
            >
              <svg viewBox="0 0 24 24" className="h-14 w-14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="9" y="3" width="6" height="12" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
            </div>
          </div>
          <p className="text-xl font-bold text-ink">{t(STATE_KEY[mode] ?? 'cuadrito.state.paused')}</p>
          <p className="text-center text-base text-muted">{t('demo.mic.hint')}</p>
        </div>
      ) : null}

      {state.quickReplies.length > 0 ? (
        <div className="flex flex-col gap-3">
          {state.quickReplies.map((reply) => (
            <BigButton key={reply.answer} variant="secondary" onClick={() => send({ type: 'QUICK_REPLY', answer: reply.answer })}>
              {t(reply.labelKey)}
            </BigButton>
          ))}
        </div>
      ) : null}

      {mode === 'text' ? (
        <div className="flex flex-col gap-3">
          <p role="note" className="rounded-xl2 bg-amber-100 p-3 text-base font-medium text-amber-900">
            {t(micReason())}
          </p>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitText();
            }}
            placeholder={t('cuadrito.textMode.placeholder')}
            className="min-h-tap field rounded-xl2 px-4 text-xl text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
          />
          <BigButton onClick={submitText}>{t('cuadrito.textMode.send')}</BigButton>
          <BigButton variant="secondary" onClick={() => send({ type: 'CHOOSE_VOICE' })}>
            {t('cuadrito.option.voice')}
          </BigButton>
        </div>
      ) : null}

      {mode === 'listening' || mode === 'speaking' || mode === 'processing' ? (
        <div className="mt-auto grid grid-cols-2 gap-3">
          <BigButton variant="secondary" onClick={() => send({ type: 'PAUSE' })}>
            {t('cuadrito.option.pause')}
          </BigButton>
          <BigButton variant="secondary" onClick={() => send({ type: 'CHOOSE_TYPE' })}>
            {t('cuadrito.option.type')}
          </BigButton>
        </div>
      ) : null}

      {mode === 'paused' ? (
        <div className="mt-auto flex flex-col gap-3">
          <BigButton onClick={() => send({ type: 'RESUME' })}>{t('cuadrito.option.resume')}</BigButton>
          <BigButton variant="secondary" onClick={() => send({ type: 'CHOOSE_TYPE' })}>
            {t('cuadrito.option.type')}
          </BigButton>
        </div>
      ) : null}

      {state.stage === 'rejected' ? (
        <Link to="/" className="py-3 text-center text-lg font-medium text-brand underline">
          {t('demo.conv.back')}
        </Link>
      ) : null}
    </AppShell>
  );
}
