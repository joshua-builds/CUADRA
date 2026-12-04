import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import AppShell from '@/components/AppShell';
import BigButton from '@/components/BigButton';
import MoneyBadge from '@/components/MoneyBadge';
import OfflineNote from '@/components/OfflineNote';
import { api } from '@/features/api';
import { getAgreement, createAgreement } from '@/features/demo/store';
import { useTranslation } from '@/i18n';

/**
 * Review: what Cuadrito wrote down, with the amount in digits and in words. Continues to
 * the confirm screen. Reads from the local demo store.
 *
 * Owner: [J].
 */
export default function Review() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const { agreementId } = useParams();

  // Older entry: the voice screen leaves a pending draft in memory and no id.
  useEffect(() => {
    if (agreementId) return;
    const draft = api.demo.getPendingDraft();
    if (!draft) return;
    const created = createAgreement(draft.terms, draft.unverified);
    api.demo.setPendingDraft(null);
    navigate(`/nuevo/${created.id}/revisar`, { replace: true });
  }, [agreementId, navigate]);

  const doc = agreementId ? getAgreement(agreementId) : undefined;

  if (!doc) {
    return (
      <AppShell>
        <h1 className="text-2xl font-extrabold text-ink">{t('review.title')}</h1>
        <p className="glass-panel rounded-xl2 p-4 text-xl text-ink">{t('demo.review.notFound')}</p>
        <BigButton onClick={() => navigate('/nuevo')}>{t('review.talkAgain')}</BigButton>
      </AppShell>
    );
  }

  const { terms } = doc;
  const missing = [
    terms.what.trim().length < 3 ? t('review.needWhat') : null,
    terms.amount === null ? t('review.needAmount') : null,
    terms.deadline === null ? t('review.needDate') : null,
  ].filter((m): m is string => m !== null);
  const date = terms.deadline ? api.conversation.dateInWords(terms.deadline, locale) : t('constancia.notDefined');

  return (
    <AppShell>
      <h1 className="text-2xl font-extrabold text-ink">{t('review.title')}</h1>
      <OfflineNote />
      {doc.unverified ? <p className="glass-panel rounded-xl2 p-3 text-lg text-ink">{t('constancia.unverified')}</p> : null}

      <section className="glass-panel flex flex-col gap-3 rounded-xl2 p-4">
        <p className="text-xl font-bold text-ink">{terms.what || t('constancia.notDefined')}</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-lg text-muted">{t('demo.field.amount')}</span>
          {terms.amount ? <MoneyBadge value={terms.amount} withWords size="lg" /> : <span className="text-lg text-ink">{t('constancia.notDefined')}</span>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-lg text-muted">{t('demo.field.deadline')}</span>
          <span className="text-lg font-semibold text-ink">{date}</span>
        </div>
        {terms.place ? (
          <p className="text-lg text-ink">
            <span className="text-muted">{t('demo.field.place')}: </span>
            {terms.place}
          </p>
        ) : null}
        {terms.includes.length > 0 ? (
          <div>
            <p className="text-lg text-muted">{t('demo.field.includes')}</p>
            <ul className="list-disc pl-6 text-lg text-ink">
              {terms.includes.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {terms.excludes.length > 0 ? (
          <div>
            <p className="text-lg text-muted">{t('demo.field.excludes')}</p>
            <ul className="list-disc pl-6 text-lg text-ink">
              {terms.excludes.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {missing.map((m) => (
        <p key={m} className="rounded-xl2 bg-danger/10 p-3 text-lg font-semibold text-danger">
          {m}
        </p>
      ))}
      <p className="glass-panel rounded-xl2 p-3 text-lg text-ink">{t('constancia.notice')}</p>

      <div className="mt-auto flex flex-col gap-3">
        {missing.length === 0 ? (
          <BigButton onClick={() => navigate(`/nuevo/${doc.id}/confirmar`)}>{t('demo.review.continue')}</BigButton>
        ) : (
          <BigButton onClick={() => navigate('/nuevo')}>{t('review.talkAgain')}</BigButton>
        )}
        <BigButton variant="secondary" onClick={() => navigate(`/nuevo/${doc.id}/consentimiento`)}>
          {t('demo.review.audio')}
        </BigButton>
      </div>
    </AppShell>
  );
}
