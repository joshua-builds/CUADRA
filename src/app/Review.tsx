import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import BigButton from '@/components/BigButton';
import Cuadrito from '@/components/Cuadrito';
import { computeContentHash } from '@/features/agreements/contentHash';
import { confirmCreator, getAgreement } from '@/features/demo/store';
import { useTranslation } from '@/i18n';
import { formatMoney } from '@/shared/money';

/**
 * Review screen.
 *
 * Shows what Cuadrito wrote down, exactly as it will be sealed, before confirming. The
 * confirmation here is a demonstration: no fingerprint is read or stored.
 *
 * Owner: [J].
 */
export default function Review() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const { agreementId } = useParams();
  const agreement = agreementId ? getAgreement(agreementId) : undefined;
  const [seal, setSeal] = useState('');

  useEffect(() => {
    if (!agreement) return;
    let alive = true;
    computeContentHash(agreement.terms).then(
      (hash) => {
        if (alive) setSeal(hash.slice(0, 12));
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [agreement?.id]);

  if (!agreement) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
        <p className="text-xl text-ink">{t('demo.review.notFound')}</p>
        <Link to="/nuevo" className="text-lg font-medium text-brand underline">
          {t('demo.review.redo')}
        </Link>
      </main>
    );
  }

  const { terms } = agreement;
  const none = t('constancia.notDefined');
  const date = terms.deadline ? safeDate(terms.deadline, locale) : none;
  const rows: Array<[string, string]> = [
    [t('cuadrito.field.what'), terms.what || none],
    [t('cuadrito.field.amount'), terms.amount ? formatMoney(terms.amount) : none],
    [t('cuadrito.field.deadline'), date],
    [t('cuadrito.field.place'), terms.place ?? none],
    [t('cuadrito.field.includes'), terms.includes.length > 0 ? terms.includes.join('. ') : none],
    [t('cuadrito.field.excludes'), terms.excludes.length > 0 ? terms.excludes.join('. ') : none],
  ];

  const confirm = () => {
    confirmCreator(agreement.id);
    navigate(`/nuevo/${agreement.id}/invitar`);
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
      <div className="flex items-center gap-3">
        <Cuadrito size={64} />
        <h1 className="text-2xl font-semibold text-ink">{t('review.title')}</h1>
      </div>
      <p className="text-base text-muted">{t('review.warning')}</p>

      <dl className="flex flex-col gap-3">
        {rows.map(([label, value]) => (
          <div key={label} className="rounded-xl2 bg-white p-4 ring-1 ring-inset ring-black/5">
            <dt className="text-base text-muted">{label}</dt>
            <dd className="text-xl font-medium text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      {agreement.unverified ? (
        <p role="note" className="rounded-xl2 bg-danger/10 p-3 text-base text-danger">
          {t('constancia.unverified')}
        </p>
      ) : null}

      <p className="text-base text-muted">{t('constancia.notice')}</p>
      {seal ? (
        <p className="text-base text-muted">
          {t('constancia.seal.label')}: <span className="font-mono text-ink">{seal}</span>
        </p>
      ) : null}

      <div className="mt-auto flex flex-col gap-3">
        <BigButton onClick={confirm} hint={t('demo.review.confirmHint')}>
          {t('demo.review.confirm')}
        </BigButton>
        <BigButton variant="secondary" onClick={() => navigate('/nuevo')}>
          {t('demo.review.redo')}
        </BigButton>
      </div>
    </main>
  );
}

function safeDate(iso: string, locale: string): string {
  const parsed = new Date(`${iso}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? iso : parsed.toLocaleDateString(locale === 'en' ? 'en-US' : 'es-PE', { dateStyle: 'long' });
}
