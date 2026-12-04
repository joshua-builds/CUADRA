import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import BigButton from '@/components/BigButton';
import Cuadrito from '@/components/Cuadrito';
import { advanceStage, canAdvance, getAgreement, type DemoAgreement, type DemoStageStatus } from '@/features/demo/store';
import { useTranslation } from '@/i18n';
import { formatMoney } from '@/shared/money';

/**
 * AgreementLive screen.
 *
 * The live agreement: stages, simulated payments and the timeline. Every payment is
 * simulated and says so on screen, with a "SIM-" reference.
 *
 * Owner: [J]. Demonstration build: one phone plays both sides, so each action names who
 * would do it.
 */
export default function AgreementLive() {
  const { t, locale } = useTranslation();
  const { agreementId } = useParams();
  const [agreement, setAgreement] = useState<DemoAgreement | undefined>(() =>
    agreementId ? getAgreement(agreementId) : undefined,
  );

  if (!agreement) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
        <p className="text-xl text-ink">{t('demo.review.notFound')}</p>
        <Link to="/" className="text-lg font-medium text-brand underline">
          {t('demo.conv.back')}
        </Link>
      </main>
    );
  }

  const act = (order: number) => setAgreement(advanceStage(agreement.id, order));
  const time = (at: number) =>
    new Date(at).toLocaleTimeString(locale === 'en' ? 'en-US' : 'es-PE', { hour: '2-digit', minute: '2-digit' });

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 p-4">
      <p role="note" className="rounded-xl2 bg-brand/10 p-3 text-base text-brand-ink">
        {t('agreementLive.simulated')}
      </p>

      <div className="flex items-center gap-3">
        <Cuadrito size={64} />
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-ink">
            {agreement.status === 'completed' ? t('demo.live.completed') : t('agreementLive.title')}
          </h1>
          <p className="truncate text-lg text-muted">{agreement.terms.what}</p>
        </div>
      </div>

      {agreement.status === 'declined' ? (
        <p className="text-xl text-ink">{t('demo.live.declined')}</p>
      ) : null}

      <section aria-labelledby="stages-title" className="flex flex-col gap-3">
        <h2 id="stages-title" className="text-xl font-semibold text-ink">
          {t('agreementLive.stages')}
        </h2>
        {agreement.stages.map((stage) => {
          const actionable = canAdvance(agreement, stage.order);
          const status: DemoStageStatus = stage.status;
          return (
            <div key={stage.order} className="flex flex-col gap-2 rounded-xl2 bg-white p-4 ring-1 ring-inset ring-black/5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xl font-medium text-ink">{t('demo.stage.name', { n: stage.order + 1 })}</p>
                <p className="text-xl font-semibold tabular-nums text-ink">{formatMoney(stage.amount)}</p>
              </div>
              <p className={['text-lg font-medium', status === 'paid' ? 'text-ok' : 'text-muted'].join(' ')}>
                {t(`demo.stage.status.${status}`)}
              </p>
              {stage.simulatedPaymentRef ? (
                <p className="font-mono text-base text-muted">{t('demo.stage.ref', { ref: stage.simulatedPaymentRef })}</p>
              ) : null}
              {actionable && status !== 'paid' ? (
                <>
                  <BigButton onClick={() => act(stage.order)}>{t(`demo.stage.action.${status}`)}</BigButton>
                  <p className="text-center text-base text-muted">{t(`demo.stage.role.${status}`)}</p>
                </>
              ) : null}
            </div>
          );
        })}
      </section>

      <section aria-labelledby="timeline-title" className="flex flex-col gap-2">
        <h2 id="timeline-title" className="text-xl font-semibold text-ink">
          {t('agreementLive.timeline')}
        </h2>
        <ol className="flex flex-col gap-2">
          {[...agreement.events].reverse().map((event) => (
            <li key={event.id} className="flex gap-3 text-lg text-ink">
              <span className="tabular-nums text-muted">{time(event.at)}</span>
              <span>{t(`demo.event.${event.kind}`, { n: (event.stageOrder ?? 0) + 1 })}</span>
            </li>
          ))}
        </ol>
      </section>

      <Link to="/acerca" className="py-3 text-center text-lg font-medium text-brand underline">
        {t('about.title')}
      </Link>
    </main>
  );
}
