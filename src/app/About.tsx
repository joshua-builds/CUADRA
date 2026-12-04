/**
 * What Cuadra is, what it is not, and what is real or simulated in this demo.
 *
 * Owner: [J]. Screens read and write exclusively through src/features/api.
 */
import { useNavigate } from 'react-router-dom';
import Screen, { Action } from '@/components/Screen';
import { useTranslation } from '@/i18n';

export default function About() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const text = [t('about.isNot'), t('constancia.notice'), t('about.real'), t('about.demoList')];
  return (
    <Screen title={t('about.title')} listenText={text.join(' ')} demoBanner footer={<Action onClick={() => navigate('/')}>{t('common.back')}</Action>}>
      <p className="text-xl">{t('about.isNot')}</p>
      <p className="rounded-xl2 bg-brand/5 p-3 text-lg">{t('constancia.notice')}</p>
      <h2 className="text-xl font-semibold">{t('about.real')}</h2>
      <p className="text-lg">{t('about.demoList')}</p>
    </Screen>
  );
}
