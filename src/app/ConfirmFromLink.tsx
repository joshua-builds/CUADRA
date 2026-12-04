import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import BigButton from '@/components/BigButton';
import Cuadrito from '@/components/Cuadrito';
import SpeakButton from '@/components/SpeakButton';
import { answerFromLink, getAgreementByToken, type DemoAgreement } from '@/features/demo/store';
import { useTranslation } from '@/i18n';
import { formatMoney } from '@/shared/money';

/**
 * ConfirmFromLink screen.
 *
 * Counterpart entry point: summary on screen and as audio, then one tap. No install, no
 * account, no reason asked when declining. The proof level is stated in plain words.
 *
 * Owner: [J].
 */
export default function ConfirmFromLink() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { inviteToken } = useParams();
  const [agreement, setAgreement] = useState<DemoAgreement | undefined>(() =>
    inviteToken ? getAgreementByToken(inviteToken) : undefined,
  );
  const [justDeclined, setJustDeclined] = useState(false);

  if (!agreement || !inviteToken || !agreement.creatorConfirmed) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
        <Cuadrito size={80} />
        <p className="text-xl text-ink">{t('confirmFromLink.expired')}</p>
      </main>
    );
  }

  const who = agreement.creatorName || t('demo.link.someone');
  const none = t('constancia.notDefined');
  const amount = agreement.terms.amount ? formatMoney(agreement.terms.amount) : none;
  const spoken = `${t('demo.link.intro', { name: who })} ${agreement.terms.what}. ${t('cuadrito.field.amount')}: ${amount}.`;

  const answer = (agree: boolean) => {
    const next = answerFromLink(inviteToken, agree);
    setAgreement(next);
    if (agree && next) navigate(`/acuerdo/${next.id}`);
    if (!agree) setJustDeclined(true);
  };

  if (justDeclined || agreement.status === 'declined') {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
        <Cuadrito size={80} />
        <p className="text-xl text-ink">{t('demo.link.declined')}</p>
      </main>
    );
  }

  if (agreement.status !== 'invited') {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
        <Cuadrito size={80} />
        <p className="text-xl text-ink">{t('demo.link.confirmed')}</p>
        <Link to={`/acuerdo/${agreement.id}`} className="text-lg font-medium text-brand underline">
          {t('demo.link.open')}
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 p-4">
      <div className="flex items-center gap-3">
        <Cuadrito size={72} />
        <h1 className="text-2xl font-semibold text-ink">{t('confirmFromLink.title')}</h1>
      </div>

      <div className="rounded-xl2 bg-white p-4 ring-1 ring-inset ring-black/5">
        <p className="text-base text-muted">{t('demo.link.intro', { name: who })}</p>
        <p className="text-2xl font-medium text-ink">{agreement.terms.what}</p>
        <p className="pt-2 text-xl text-ink">
          {t('cuadrito.field.amount')}: {amount}
        </p>
      </div>

      <div>
        <SpeakButton text={spoken} label={t('common.listen')} />
      </div>
      <p className="text-base text-muted">{t('demo.live.proofNote')}</p>

      <div className="mt-auto flex flex-col gap-3">
        <BigButton onClick={() => answer(true)}>{t('confirmFromLink.agree')}</BigButton>
        <BigButton variant="secondary" onClick={() => answer(false)}>
          {t('demo.link.noConfirm')}
        </BigButton>
      </div>
    </main>
  );
}
