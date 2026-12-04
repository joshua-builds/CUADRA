import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import AppShell from '@/components/AppShell';
import BigButton from '@/components/BigButton';
import MoneyBadge from '@/components/MoneyBadge';
import OfflineNote from '@/components/OfflineNote';
import { api } from '@/features/api';
import { advanceStage, canAdvance, getAgreement } from '@/features/demo/store';
import { useTranslation } from '@/i18n';

/**
 * The live agreement: stages, simulated payments (always marked as simulated) and a way
 * to the history. Reads from the local demo store. Owner: [J].
 */
export default function AgreementLive() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const { agreementId = '' } = useParams();
  const [doc, setDoc] = useState(() => getAgreement(agreementId));

  if (!doc) {
    return (
      <AppShell>
        <h1 className="text-2xl font-extrabold text-ink">{t('agreementLive.title')}</h1>
        <p className="glass-panel rounded-xl2 p-4 text-xl text-ink">{t('demo.review.notFound')}</p>
        <BigButton onClick={() => navigate('/inicio')}>{t('agreementLive.back')}</BigButton>
      </AppShell>
    );
  }

  const paid = doc.stages.filter((s) => s.status === 'paid').length;
  const date = doc.terms.deadline ? api.conversation.dateInWords(doc.terms.deadline, locale) : t('constancia.notDefined');
  const waiting =
    doc.status === 'invited' ? t('demo.live.waiting') : doc.status === 'declined' ? t('demo.live.declined') : doc.status === 'completed' ? t('demo.live.completed') : null;

  return (
    <AppShell>
      <h1 className="text-2xl font-extrabold text-ink">{t('agreementLive.title')}</h1>
      <OfflineNote />
      <p role="note" className="rounded-xl2 border-2 border-dashed border-amber-600 bg-amber-50 p-3 text-lg font-semibold text-amber-900">
        {t('constancia.demo')}
      </p>

      <section className="glass-panel flex flex-col gap-2 rounded-xl2 p-4">
        <p className="text-lg font-bold text-ink">{t(`demo.status.${doc.status}`)}</p>
        <p className="text-xl text-ink">{doc.terms.what}</p>
        {doc.terms.amount ? <MoneyBadge value={doc.terms.amount} withWords size="lg" /> : null}
        <p className="text-lg text-ink">
          <span className="text-muted">{t('demo.field.deadline')}: </span>
          {date}
        </p>
        {waiting ? <p className="text-lg font-semibold text-ink">{waiting}</p> : null}
      </section>

      {doc.status === 'invited' ? (
        <BigButton variant="secondary" onClick={() => navigate(`/nuevo/${doc.id}/invitar`)}>
          {t('agreementLive.inviteAgain')}
        </BigButton>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold text-ink">
          {t('agreementLive.stages')} · {t('agreementLive.paidOf', { paid, total: doc.stages.length })}
        </h2>
        {doc.status !== 'active' && doc.status !== 'completed' ? <p className="text-lg text-muted">{t('agreementLive.notActive')}</p> : null}
        {doc.stages.map((s) => (
          <article key={s.order} className="glass-panel flex flex-col gap-2 rounded-xl2 p-4" data-status={s.status}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-lg font-semibold text-ink">{t('demo.stage.name', { n: s.order + 1 })}</p>
              <MoneyBadge value={s.amount} />
            </div>
            <p className={['text-lg font-semibold', s.status === 'paid' ? 'text-ok' : 'text-muted'].join(' ')}>
              {t(`demo.stage.status.${s.status}`)}
            </p>
            {s.simulatedPaymentRef ? <p className="text-base text-muted">{t('demo.stage.ref', { ref: s.simulatedPaymentRef })}</p> : null}
            {s.status !== 'paid' && canAdvance(doc, s.order) ? (
              <>
                <p className="text-base text-muted">{t(`demo.stage.role.${s.status}`)}</p>
                <BigButton onClick={() => setDoc(advanceStage(doc.id, s.order))}>{t(`demo.stage.action.${s.status}`)}</BigButton>
              </>
            ) : null}
          </article>
        ))}
      </section>

      <p className="text-base text-muted">{t('demo.live.proofNote')}</p>

      <div className="mt-auto flex flex-col gap-3">
        <BigButton onClick={() => navigate(`/acuerdo/${doc.id}/historial`)}>{t('demo.history.open')}</BigButton>
        <BigButton variant="secondary" onClick={() => navigate('/inicio')}>
          {t('agreementLive.back')}
        </BigButton>
      </div>
    </AppShell>
  );
}
