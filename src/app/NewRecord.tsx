import { useEffect, useRef, useState } from 'react';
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
  listening: 'bg-ok text-white shadow-[0_0_0_10px_rgb(22_128_85/0.25)] motion-safe:animate-pulse',
  processing: 'bg-muted text-white',
  speaking: 'bg-brand text-white shadow-[0_0_0_10px_rgb(91_46_155/0.2)]',
  paused: 'bg-black/20 text-ink',
};

const STATE_KEY: Record<string, string> = {
  listening: 'cuadrito.state.listening',
  processing: 'cuadrito.state.processing',
  speaking: 'cuadrito.state.speaking',
  paused: 'cuadrito.state.paused',
};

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
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 p-4">
      <p role="note" className="rounded-xl2 bg-brand/10 p-3 text-base text-brand-ink">
        {t('constancia.demo')}
      </p>

      <div className="flex flex-col items-center gap-3">
        <Cuadrito mood={mode === 'listening' ? 'listening' : mode === 'speaking' ? 'speaking' : 'idle'} />
        {caption.map((line, i) => (
          <p key={i} aria-live="polite" className="text-center text-2xl font-medium leading-snug text-ink">
            {line}
          </p>
        ))}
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
        <div className="flex flex-col items-center gap-2" aria-live="polite">
          <div
            className={['grid h-28 w-28 place-items-center rounded-full text-lg font-semibold', RING[mode]].join(' ')}
            style={mode === 'listening' ? { transform: `scale(${1 + Math.min(level, 1) * 0.18})` } : undefined}
          >
            {t(STATE_KEY[mode] ?? 'cuadrito.state.paused')}
          </div>
          <p className="text-base text-muted">{t('demo.mic.hint')}</p>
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
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitText();
            }}
            placeholder={t('cuadrito.textMode.placeholder')}
            className="min-h-tap rounded-xl2 bg-white px-4 text-xl text-ink ring-1 ring-inset ring-black/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
          />
          <BigButton onClick={submitText}>{t('cuadrito.textMode.send')}</BigButton>
          <BigButton variant="secondary" onClick={() => send({ type: 'CHOOSE_VOICE' })}>
            {t('cuadrito.option.voice')}
          </BigButton>
        </div>
      ) : null}

      {mode === 'listening' || mode === 'speaking' || mode === 'processing' ? (
        <div className="mt-auto flex flex-col gap-3">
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
    </main>
  );
}
