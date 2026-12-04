import { useNavigate, useParams } from 'react-router-dom';
import AppShell from '@/components/AppShell';
import BigButton from '@/components/BigButton';
import MoneyBadge from '@/components/MoneyBadge';
import OfflineNote from '@/components/OfflineNote';
import { api } from '@/features/api';
import { getAgreement, type DemoEvent } from '@/features/demo/store';
import { useTranslation } from '@/i18n';

/**
 * History of one agreement, plus "descargar constancia": the browser's print dialog on a
 * clean view (save as PDF from there). No PDF library. Owner: [J].
 */
export default function History() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const { agreementId = '' } = useParams();
  const doc = getAgreement(agreementId);

  if (!doc) {
    return (
      <AppShell>
        <h1 className="text-2xl font-extrabold text-ink">{t('demo.history.title')}</h1>
        <p className="glass-panel rounded-xl2 p-4 text-xl text-ink">{t('demo.review.notFound')}</p>
        <BigButton onClick={() => navigate('/inicio')}>{t('agreementLive.back')}</BigButton>
      </AppShell>
    );
  }

  const when = (at: number) => new Date(at).toLocaleString(locale === 'en' ? 'en-US' : 'es-PE', { dateStyle: 'medium', timeStyle: 'short' });
  const label = (e: DemoEvent) => t(`demo.event.${e.kind}`, { n: (e.stageOrder ?? 0) + 1 });
  const date = doc.terms.deadline ? api.conversation.dateInWords(doc.terms.deadline, locale) : t('constancia.notDefined');
  const events = [...doc.events].sort((a, b) => a.at - b.at);

  return (
    <>
      <style>{'@media print { body { background: #fff !important; } }'}</style>
      <div className="print:hidden">
        <AppShell>
          <h1 className="text-2xl font-extrabold text-ink">{t('demo.history.title')}</h1>
          <OfflineNote />
          <p className="text-xl font-semibold text-ink">{doc.terms.what}</p>

          <ol className="glass-panel flex flex-col gap-4 rounded-xl2 p-4">
            {events.map((e) => (
              <li key={e.id} className="flex gap-3">
                <span className="mt-2 h-3 w-3 shrink-0 rounded-full bg-brand" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-semibold text-ink">{label(e)}</p>
                  <p className="text-base text-muted">
                    <time dateTime={new Date(e.at).toISOString()}>{when(e.at)}</time>
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <p className="text-base text-muted">{t('demo.history.note')}</p>

          <div className="mt-auto flex flex-col gap-3">
            <BigButton onClick={() => window.print()} hint={t('demo.history.downloadHint')}>
              {t('demo.history.download')}
            </BigButton>
            <BigButton variant="secondary" onClick={() => navigate(`/acuerdo/${doc.id}`)}>
              {t('common.back')}
            </BigButton>
          </div>
        </AppShell>
      </div>

      <article className="hidden bg-white p-8 text-black print:block" aria-hidden="true">
        <h1 className="text-2xl font-bold">{t('constancia.title')}</h1>
        <p className="mt-4 text-lg">{doc.terms.what}</p>
        {doc.terms.amount ? (
          <p className="mt-2 text-lg">
            {t('demo.field.amount')}: <MoneyBadge value={doc.terms.amount} withWords />
          </p>
        ) : null}
        <p className="text-lg">
          {t('demo.field.deadline')}: {date}
        </p>
        {doc.terms.place ? (
          <p className="text-lg">
            {t('demo.field.place')}: {doc.terms.place}
          </p>
        ) : null}
        <p className="text-lg">{t(`demo.status.${doc.status}`)}</p>
        <h2 className="mt-6 text-xl font-bold">{t('demo.history.title')}</h2>
        <ol className="mt-2 flex flex-col gap-2">
          {events.map((e) => (
            <li key={e.id} className="text-lg">
              {when(e.at)} - {label(e)}
            </li>
          ))}
        </ol>
        {doc.stages.some((s) => s.simulatedPaymentRef) ? <p className="mt-4 text-lg">{t('constancia.demo')}</p> : null}
        <p className="mt-6 text-base">{t('constancia.notice')}</p>
      </article>
    </>
  );
}
