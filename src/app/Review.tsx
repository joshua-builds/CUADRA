/**
 * Review: the summary of what Cuadrito wrote down, with amount in digits and in words, the
 * stages, the record notice, and the confirmation. The fingerprint is SIMULATED in this
 * demo and the button says so.
 *
 * Owner: [J]. Screens read and write exclusively through src/features/api.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import MoneyBadge from '@/components/MoneyBadge';
import Screen, { Action } from '@/components/Screen';
import { api } from '@/features/api';
import { useTranslation } from '@/i18n';

export default function Review() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const draft = api.demo.getPendingDraft();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api.demo.ensureDemo();
  }, []);

  if (!draft) {
    return (
      <Screen title={t('review.title')} listenText={t('review.noDraft')}>
        <p className="text-xl">{t('review.noDraft')}</p>
        <Action onClick={() => navigate('/')}>{t('review.talkAgain')}</Action>
      </Screen>
    );
  }

  const { terms } = draft;
  const missing = [
    terms.what.trim().length < 3 ? t('review.needWhat') : null,
    terms.amount === null ? t('review.needAmount') : null,
    terms.deadline === null ? t('review.needDate') : null,
  ].filter((m): m is string => m !== null);
  const date = terms.deadline ? api.conversation.dateInWords(terms.deadline, locale) : t('constancia.notDefined');
  const listen = [
    t('review.title'),
    terms.what,
    terms.amount ? t('constancia.summary.price', api.demo.moneyText(terms.amount)) : t('constancia.summary.priceMissing'),
    terms.deadline ? t('constancia.summary.date', { date }) : t('constancia.summary.dateMissing'),
    ...missing,
    t('constancia.notice'),
  ].join(' ');

  const confirm = async () => {
    const check = api.session.checkNickname(name);
    if (!check.ok) {
      setError(t(api.session.NICKNAME_MESSAGE[check.reason]));
      return;
    }
    setBusy(true);
    try {
      const created = await api.demo.confirmDraft(draft, check.value);
      api.demo.setPendingDraft(null);
      navigate(`/nuevo/${created.id}/invitar`);
    } catch {
      setError(t('review.warning'));
      setBusy(false);
    }
  };

  return (
    <Screen
      title={t('review.title')}
      listenText={listen}
      footer={
        missing.length === 0 ? (
          <>
            <Action onClick={confirm} disabled={busy}>
              {busy ? t('review.confirming') : `👆 ${t('review.confirm')}`}
            </Action>
            <p className="text-center text-lg font-semibold text-amber-800">{t('review.demoConfirm')}</p>
          </>
        ) : (
          <Action onClick={() => navigate('/')}>{t('review.talkAgain')}</Action>
        )
      }
    >
      {draft.unverified ? <p className="rounded-xl2 bg-amber-50 p-3 text-lg">{t('constancia.unverified')}</p> : null}
      <section className="flex flex-col gap-3 rounded-xl2 bg-white p-4 ring-1 ring-black/5">
        <p className="text-xl font-semibold">{terms.what || t('constancia.notDefined')}</p>
        <div className="flex items-center justify-between gap-2">
          <span className="text-lg text-muted">{t('cuadrito.field.monto_total')}</span>
          {terms.amount ? <MoneyBadge value={terms.amount} withWords size="lg" /> : <span className="text-lg">{t('constancia.notDefined')}</span>}
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-lg text-muted">{t('catalog.field.plazo')}</span>
          <span className="text-lg font-semibold">{date}</span>
        </div>
        {terms.place ? (
          <p className="text-lg">
            <span className="text-muted">{t('catalog.field.lugar')}: </span>
            {terms.place}
          </p>
        ) : null}
        {terms.includes.length > 0 ? (
          <div>
            <p className="text-lg text-muted">{t('newRecord.includes')}</p>
            <ul className="list-disc pl-6 text-lg">
              {terms.includes.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {terms.excludes.length > 0 ? (
          <div>
            <p className="text-lg text-muted">{t('newRecord.excludes')}</p>
            <ul className="list-disc pl-6 text-lg">
              {terms.excludes.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {terms.amount ? (
        <section className="rounded-xl2 bg-white p-4 ring-1 ring-black/5">
          <h2 className="mb-2 text-xl font-semibold">{t('review.stages')}</h2>
          <div className="flex items-center justify-between">
            <span className="text-lg">{t('review.stageAll')}</span>
            <MoneyBadge value={terms.amount} />
          </div>
        </section>
      ) : null}

      {missing.map((m) => (
        <p key={m} className="rounded-xl2 bg-danger/10 p-3 text-lg font-semibold text-danger">
          {m}
        </p>
      ))}

      {missing.length === 0 ? (
        <label className="flex flex-col gap-2">
          <span className="text-xl font-semibold">{t('review.counterpart')}</span>
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            className="min-h-tap rounded-xl2 border-2 border-black/20 px-4 text-2xl"
          />
          <span className="text-base text-muted">{t('review.counterpartHint')}</span>
        </label>
      ) : null}
      {error ? <p className="text-lg font-semibold text-danger">{error}</p> : null}

      <p className="rounded-xl2 bg-brand/5 p-3 text-lg">{t('constancia.notice')}</p>
    </Screen>
  );
}
