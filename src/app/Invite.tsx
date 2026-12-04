/**
 * Invite: the link and a QR code for the other person, plus "Ver como la otra persona"
 * for the single-device demo.
 *
 * Owner: [J]. Screens read and write exclusively through src/features/api.
 */
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Screen, { Action } from '@/components/Screen';
import { api } from '@/features/api';
import { useTranslation } from '@/i18n';

export default function Invite() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { agreementId = '' } = useParams();
  const [token, setToken] = useState<string | null>(null);
  const [svg, setSvg] = useState('');

  useEffect(() => {
    let alive = true;
    void api.demo
      .ensureDemo()
      .then(() => api.demo.invite(agreementId))
      .then(async (tk) => {
        if (!alive) return;
        setToken(tk);
        setSvg(await api.demo.qrSvg(`${window.location.origin}/c/${tk}`));
      })
      .catch(() => navigate('/inicio'));
    return () => {
      alive = false;
    };
  }, [agreementId, navigate]);

  const link = token ? `${window.location.origin}/c/${token}` : '';
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(t('invite.whatsappText', { link }))}`;

  return (
    <Screen
      title={t('invite.title')}
      listenText={`${t('invite.title')}. ${t('invite.waiting')}. ${t('invite.demoNote')}`}
      footer={
        <>
          <Action onClick={() => token && navigate(`/c/${token}`)} disabled={!token}>
            👀 {t('invite.viewAsOther')}
          </Action>
          <Action variant="secondary" onClick={() => navigate(`/acuerdo/${api.demo.resolveId(agreementId)}`)}>
            {t('agreementLive.title')}
          </Action>
        </>
      }
    >
      <p className="text-xl font-semibold">{t('invite.waiting')}</p>
      <section className="flex flex-col items-center gap-3 rounded-xl2 bg-white p-4 ring-1 ring-black/5">
        <h2 className="self-start text-xl font-semibold">{t('invite.qr')}</h2>
        <div className="w-56" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
      </section>
      <section className="flex flex-col gap-2 rounded-xl2 bg-white p-4 ring-1 ring-black/5">
        <h2 className="text-xl font-semibold">{t('invite.link')}</h2>
        <p className="break-all text-lg">{link}</p>
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className="grid min-h-tap place-items-center rounded-xl2 bg-ok px-5 text-xl font-semibold text-white"
        >
          {t('invite.send')}
        </a>
      </section>
      <p className="text-lg text-muted">{t('invite.demoNote')}</p>
    </Screen>
  );
}
