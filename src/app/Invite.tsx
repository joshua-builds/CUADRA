import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import AppShell from '@/components/AppShell';
import BigButton from '@/components/BigButton';
import OfflineNote from '@/components/OfflineNote';
import { getAgreement } from '@/features/demo/store';
import { useTranslation } from '@/i18n';

/** The link and a QR code for the other person, plus a preview for the one-phone demo. Owner: [J]. */
export default function Invite() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { agreementId = '' } = useParams();
  const doc = getAgreement(agreementId);
  const [svg, setSvg] = useState('');
  const [copied, setCopied] = useState(false);

  const link = doc ? `${window.location.origin}/c/${doc.token}` : '';

  useEffect(() => {
    if (!link) return;
    let alive = true;
    void QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then((s) => {
      if (alive) setSvg(s);
    });
    return () => {
      alive = false;
    };
  }, [link]);

  if (!doc) {
    return (
      <AppShell>
        <h1 className="text-2xl font-extrabold text-ink">{t('invite.title')}</h1>
        <p className="glass-panel rounded-xl2 p-4 text-xl text-ink">{t('demo.review.notFound')}</p>
        <BigButton onClick={() => navigate('/nuevo')}>{t('review.talkAgain')}</BigButton>
      </AppShell>
    );
  }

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
    <AppShell>
      <h1 className="text-2xl font-extrabold text-ink">{t('invite.title')}</h1>
      <OfflineNote />
      <p className="text-xl font-semibold text-ink">{t('invite.waiting')}</p>

      <section className="glass-panel flex flex-col items-center gap-3 rounded-xl2 p-4">
        <p className="self-start text-lg font-bold text-ink">{t('demo.invite.qr')}</p>
        <div className="w-56 rounded-xl2 bg-white p-2" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
      </section>

      <section className="glass-panel flex flex-col gap-3 rounded-xl2 p-4">
        <h2 className="text-lg font-bold text-ink">{t('demo.invite.link')}</h2>
        <p className="break-all text-lg text-ink">{link}</p>
        <BigButton variant="secondary" onClick={copy}>
          {copied ? t('demo.invite.copied') : t('demo.invite.copy')}
        </BigButton>
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className="grid min-h-tap place-items-center rounded-xl2 bg-ok px-5 text-lg font-semibold text-white"
        >
          {t('invite.send')}
        </a>
      </section>

      <p className="text-base text-muted">{t('demo.invite.note')}</p>

      <div className="mt-auto flex flex-col gap-3">
        <BigButton onClick={() => navigate(`/c/${doc.token}`)}>{t('demo.invite.preview')}</BigButton>
        <BigButton variant="secondary" onClick={() => navigate(`/acuerdo/${doc.id}`)}>
          {t('agreementLive.title')}
        </BigButton>
      </div>
    </AppShell>
  );
}
