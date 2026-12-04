import { useNavigate, useParams } from 'react-router-dom';
import AppShell from '@/components/AppShell';
import BigButton from '@/components/BigButton';
import Cuadrito from '@/components/Cuadrito';
import { useTranslation } from '@/i18n';

/**
 * Optional consent to keep the audio of the talk. Audio only, two people, and it never
 * blocks the flow: either answer continues. In this demo the choice is stored on this
 * device and nothing is recorded.
 *
 * Owner: [J].
 */
const FACTS = ['who', 'why', 'where', 'howLong'] as const;

export function consentKey(agreementId: string): string {
  return `cuadra.demo.audio.${agreementId}`;
}

export default function Consent() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { agreementId = '' } = useParams();

  const choose = (accepted: boolean) => {
    try {
      window.localStorage.setItem(consentKey(agreementId), accepted ? 'yes' : 'no');
    } catch {
      // Storage blocked: the demo continues anyway, the choice is just not remembered.
    }
    navigate(`/nuevo/${agreementId}/revisar`);
  };

  return (
    <AppShell>
      <div className="flex items-center gap-3">
        <Cuadrito size={72} />
        <div>
          <h1 className="text-2xl font-extrabold leading-tight text-ink">{t('demo.consent.title')}</h1>
          <p className="text-base text-muted">{t('demo.consent.optional')}</p>
        </div>
      </div>

      <p role="note" className="glass-panel rounded-xl2 p-3 text-base text-ink">
        {t('demo.consent.ai')}
      </p>

      <ul className="flex flex-col gap-3">
        {FACTS.map((f) => (
          <li key={f} className="glass-panel rounded-xl2 p-4">
            <p className="text-lg font-bold text-ink">{t(`demo.consent.${f}`)}</p>
            <p className="text-lg text-ink">{t(`demo.consent.${f}.text`)}</p>
          </li>
        ))}
      </ul>

      <p className="text-base text-muted">{t('demo.consent.demoNote')}</p>

      <div className="mt-auto flex flex-col gap-3">
        <BigButton onClick={() => choose(true)}>{t('demo.consent.accept')}</BigButton>
        <BigButton variant="secondary" onClick={() => choose(false)}>
          {t('demo.consent.decline')}
        </BigButton>
      </div>
    </AppShell>
  );
}
