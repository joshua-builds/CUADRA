import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import AppShell from '@/components/AppShell';
import BigButton from '@/components/BigButton';
import MoneyBadge from '@/components/MoneyBadge';
import OfflineNote from '@/components/OfflineNote';
import { confirmCreator, getAgreement } from '@/features/demo/store';
import { useTranslation } from '@/i18n';

/**
 * Confirm with the fingerprint. SIMULATED: no biometric is read and nothing is stored
 * about a finger. The screen says so. Owner: [J].
 */
export default function Confirm() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { agreementId = '' } = useParams();
  const [phase, setPhase] = useState<'ready' | 'loading' | 'done'>(() => (getAgreement(agreementId)?.creatorConfirmed ? 'done' : 'ready'));
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);

  const doc = getAgreement(agreementId);
  if (!doc) {
    return (
      <AppShell>
        <h1 className="text-2xl font-extrabold text-ink">{t('demo.confirm.title')}</h1>
        <p className="glass-panel rounded-xl2 p-4 text-xl text-ink">{t('demo.review.notFound')}</p>
        <BigButton onClick={() => navigate('/nuevo')}>{t('review.talkAgain')}</BigButton>
      </AppShell>
    );
  }

  const press = () => {
    setPhase('loading');
    timer.current = window.setTimeout(() => {
      confirmCreator(doc.id);
      setPhase('done');
    }, 900);
  };

  return (
    <AppShell>
      <h1 className="text-2xl font-extrabold text-ink">{t('demo.confirm.title')}</h1>
      <OfflineNote />

      <section className="glass-panel flex flex-col items-center gap-4 rounded-xl2 p-6 text-center" aria-live="polite">
        <div
          aria-hidden="true"
          className={[
            'grid h-28 w-28 place-items-center rounded-full bg-gradient-to-b from-[#0d7a6f] to-brand text-5xl text-white shadow-lg shadow-brand/30',
            phase === 'loading' ? 'motion-safe:animate-pulse' : '',
          ].join(' ')}
        >
          {phase === 'done' ? '✓' : '👆'}
        </div>
        {phase === 'done' ? (
          <>
            <p className="text-2xl font-extrabold text-ink">{t('demo.confirm.done')}</p>
            {doc.terms.amount ? <MoneyBadge value={doc.terms.amount} withWords size="lg" /> : null}
            <p className="text-lg text-ink">{doc.terms.what}</p>
          </>
        ) : (
          <>
            <p className="text-xl text-ink">{phase === 'loading' ? t('demo.confirm.loading') : t('demo.confirm.intro')}</p>
            {doc.terms.amount ? <MoneyBadge value={doc.terms.amount} withWords size="lg" /> : null}
          </>
        )}
      </section>

      <p role="note" className="rounded-xl2 border-2 border-dashed border-amber-600 bg-amber-50 p-3 text-lg font-semibold text-amber-900">
        {t('demo.confirm.simNote')}
      </p>
      <p className="text-base text-muted">{t('constancia.notice')}</p>

      <div className="mt-auto flex flex-col gap-3">
        {phase === 'done' ? (
          <BigButton onClick={() => navigate(`/nuevo/${doc.id}/invitar`)}>{t('demo.confirm.next')}</BigButton>
        ) : (
          <BigButton onClick={press} loading={phase === 'loading'}>
            {t('demo.confirm.button')}
          </BigButton>
        )}
        <BigButton variant="secondary" onClick={() => navigate(`/nuevo/${doc.id}/revisar`)}>
          {t('common.back')}
        </BigButton>
      </div>
    </AppShell>
  );
}
