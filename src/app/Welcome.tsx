/**
 * Welcome and conversation: "Habla con Cuadrito".
 *
 * Owner: [J]. Nothing is asked for on load. The big button's tap starts the spoken notice;
 * consent, then the microphone, come after it (src/features/conversation/machine.ts).
 * The welcome and the conversation are one screen on purpose: the browser only lets the
 * voice start from a tap, so the tap and the voice must happen on the same page.
 *
 * Screens read and write exclusively through src/features/api.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import Cuadrito from '@/components/Cuadrito';
import MicButton, { type MicState } from '@/components/MicButton';
import Screen, { Action } from '@/components/Screen';
import { api } from '@/features/api';
import type { Conversation, ConversationState, Note } from '@/features/api';
import { translateEs, useTranslation } from '@/i18n';

function micStateOf(s: ConversationState): MicState {
  if (s.mode === 'listening') return 'listening';
  if (s.mode === 'processing') return 'processing';
  if (s.mode === 'speaking' || s.mode === 'notice') return 'speaking';
  return 'paused';
}

export default function Welcome() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const ref = useRef<Conversation | null>(null);
  const [, force] = useState(0);
  const [typed, setTyped] = useState('');
  const [level, setLevel] = useState(0);

  // One conversation per visit and per language. Disposed on leave.
  useEffect(() => {
    void api.demo.ensureDemo();
    const { conversation } = api.demo.startTalk({
      locale,
      t,
      tEs: translateEs,
      onDraft: (draft) => {
        api.demo.setPendingDraft(draft);
        // Let Cuadrito finish its last line, then show the summary.
        setTimeout(() => navigate('/nuevo/revisar'), 2500);
      },
    });
    ref.current = conversation;
    const off = conversation.subscribe(() => force((n) => n + 1));
    const offLevel = conversation.subscribeLevel(setLevel);
    force((n) => n + 1);
    return () => {
      off();
      offLevel();
      conversation.dispose();
      ref.current = null;
    };
  }, [locale, navigate, t]);

  const c = ref.current;
  const state = useSyncExternalStore(
    (cb) => c?.subscribe(cb) ?? (() => undefined),
    () => c?.getState() ?? null,
  );
  if (!c || !state) return null;
  const caption = c.getCaption().join(' ');
  const send = c.send;

  if (state.mode === 'welcome') {
    return (
      <Screen title={t('cuadrito.name')} listenText={`${t('welcome.intro')} ${t('cuadrito.welcome.tap')}`}>
        <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
          <Cuadrito size={180} />
          <p className="text-xl">{t('welcome.intro')}</p>
          {state.caption.length > 0 ? <p className="text-xl font-semibold text-danger">{caption}</p> : null}
          <button
            type="button"
            onClick={() => send({ type: 'TAP_START', ttsAvailable: api.demo.voiceAvailable() })}
            className="min-h-[10rem] w-full rounded-[2rem] bg-brand px-6 text-3xl font-bold text-white shadow-[0_0_40px_6px_rgb(91_46_155/0.45)] active:bg-brand-ink"
          >
            {t('cuadrito.welcome.tap')}
          </button>
        </div>
        <Action variant="secondary" onClick={() => navigate('/inicio')}>
          {t('welcome.mine')}
        </Action>
        <Action variant="quiet" onClick={() => navigate('/acerca')}>
          {t('welcome.about')}
        </Action>
      </Screen>
    );
  }

  const notes = state.noteOrder.map((f) => state.notes[f]).filter((n): n is Note => n !== undefined);
  const mood = state.mode === 'listening' ? 'listening' : state.mode === 'speaking' || state.mode === 'notice' ? 'speaking' : 'idle';
  const offerChoices = state.mode === 'paused' && state.silenceStrikes >= 2;

  return (
    <Screen title={t('talk.title')} listenText={caption}>
      <div className="flex flex-col items-center gap-3">
        <Cuadrito mood={mood} size={110} />
        <p className="min-h-[5rem] text-center text-2xl font-semibold leading-snug" aria-live="polite">
          {caption}
        </p>
      </div>

      {state.mode === 'notice' && !api.demo.voiceAvailable() && !state.consent ? (
        <Action onClick={() => send({ type: 'NOTICE_ACK_TEXT' })}>{t('cuadrito.notice.ack')}</Action>
      ) : null}

      {state.stage !== 'rejected' && state.mode !== 'notice' && state.mode !== 'text' ? (
        <MicButton
          state={micStateOf(state)}
          level={level}
          onPress={() => {
            if (state.mode === 'paused') send({ type: 'RESUME' });
            else if (state.mode === 'listening' || state.mode === 'speaking') send({ type: 'PAUSE' });
          }}
        />
      ) : null}

      {state.quickReplies.length > 0 && (state.mode === 'listening' || state.mode === 'text') ? (
        <div className="grid grid-cols-1 gap-2">
          {state.quickReplies.map((q) => (
            <Action key={q.labelKey} variant="secondary" onClick={() => send({ type: 'QUICK_REPLY', answer: q.answer })}>
              {t(q.labelKey)}
            </Action>
          ))}
        </div>
      ) : null}

      {offerChoices ? (
        <div className="grid grid-cols-1 gap-2">
          <Action onClick={() => send({ type: 'CHOOSE_TYPE' })}>{t('cuadrito.option.type')}</Action>
          <Action variant="secondary" onClick={() => send({ type: 'CHOOSE_REPEAT' })}>
            {t('cuadrito.option.repeat')}
          </Action>
        </div>
      ) : null}

      {state.mode === 'text' ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim().length === 0) return;
            send({ type: 'TEXT_ANSWER', text: typed });
            setTyped('');
          }}
        >
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={t('cuadrito.textMode.placeholder')}
            aria-label={t('cuadrito.textMode.placeholder')}
            className="min-h-tap rounded-xl2 border-2 border-black/20 px-4 text-2xl"
          />
          <Action>{t('cuadrito.textMode.send')}</Action>
          <Action variant="secondary" onClick={() => send({ type: 'CHOOSE_VOICE' })}>
            {t('cuadrito.option.voice')}
          </Action>
        </form>
      ) : null}

      {state.stage === 'rejected' ? (
        <Action onClick={() => window.location.assign('/')}>{t('talk.restart')}</Action>
      ) : null}

      <section aria-label={t('talk.notes')} className="rounded-xl2 bg-white p-4 ring-1 ring-black/5">
        <h2 className="mb-2 text-xl font-semibold">{t('talk.notes')}</h2>
        {notes.length === 0 ? (
          <p className="text-lg text-muted">{t('talk.noNotes')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {notes.map((n) => (
              <li key={n.field} className="text-lg">
                <span className="font-semibold">{t(n.labelKey)}:</span> {api.conversation.renderValue(n, t, locale)}
              </li>
            ))}
          </ul>
        )}
      </section>

      {state.mode !== 'notice' && state.mode !== 'processing' ? (
        <Action variant="secondary" onClick={() => send({ type: 'REPEAT_NOTES' })}>
          {t('cuadrito.option.repeatNotes')}
        </Action>
      ) : null}
      {state.mode === 'listening' || state.mode === 'speaking' ? (
        <Action variant="quiet" onClick={() => send({ type: 'CHOOSE_TYPE' })}>
          {t('cuadrito.option.type')}
        </Action>
      ) : null}
    </Screen>
  );
}
