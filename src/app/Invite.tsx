import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import BigButton from '@/components/BigButton';
import Cuadrito from '@/components/Cuadrito';
import { getAgreement } from '@/features/demo/store';
import { useTranslation } from '@/i18n';

/**
 * Invite screen.
 *
 * Gives the creator the link for the other person. In this demonstration the other person
 * opens it on the same phone, through "Ver como la otra persona".
 *
 * Owner: [J].
 */
export default function Invite() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { agreementId } = useParams();
  const agreement = agreementId ? getAgreement(agreementId) : undefined;
  const [copied, setCopied] = useState(false);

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

  const path = `/c/${agreement.token}`;
  const link = `${window.location.origin}${path}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${t('demo.invite.whatsapp')} ${link}`)}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 p-4">
      <p role="note" className="rounded-xl2 bg-brand/10 p-3 text-base text-brand-ink">
        {t('constancia.demo')}
      </p>
      <div className="flex flex-col items-center gap-3 text-center">
        <Cuadrito size={96} mood="speaking" />
        <h1 className="text-3xl font-semibold text-ink">{t('invite.title')}</h1>
        <p className="text-lg text-muted">{t('invite.waiting')}</p>
      </div>

      <div className="rounded-xl2 bg-white p-4 ring-1 ring-inset ring-black/5">
        <p className="text-base text-muted">{t('demo.invite.link')}</p>
        <p className="break-all font-mono text-base text-ink">{link}</p>
      </div>

      <a
        href={whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-tap items-center justify-center rounded-xl2 bg-brand px-5 py-4 text-lg font-semibold text-white active:bg-brand-ink"
      >
        {t('invite.send')}
      </a>
      <BigButton variant="secondary" onClick={copy}>
        {copied ? t('demo.invite.copied') : t('demo.invite.copy')}
      </BigButton>

      <div className="mt-auto flex flex-col gap-2">
        <BigButton variant="secondary" onClick={() => navigate(path)}>
          {t('demo.invite.preview')}
        </BigButton>
        <p className="text-center text-base text-muted">{t('demo.invite.note')}</p>
      </div>
    </main>
  );
}
