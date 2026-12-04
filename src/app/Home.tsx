/**
 * My agreements, as the worker, plus the way back to Cuadrito.
 *
 * Owner: [J]. Screens read and write exclusively through src/features/api.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import MoneyBadge from '@/components/MoneyBadge';
import Screen, { Action } from '@/components/Screen';
import { api, type Agreement } from '@/features/api';
import { useTranslation } from '@/i18n';

export default function Home() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [list, setList] = useState<readonly Agreement[]>([]);

  useEffect(() => {
    let off: (() => void) | null = null;
    void api.demo.ensureDemo().then(() => {
      off = api.demo.listMine(setList);
    });
    return () => off?.();
  }, []);

  return (
    <Screen
      title={t('home.title')}
      listenText={[t('home.title'), ...list.map((a) => `${a.terms.what}. ${t(`agreement.status.${a.status}`)}`)].join('. ')}
      footer={<Action onClick={() => navigate('/')}>🐢 {t('home.newTalk')}</Action>}
    >
      {list.length === 0 ? <p className="text-xl">{t('home.empty')}</p> : null}
      {list.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => navigate(`/acuerdo/${a.id}`)}
          className="flex min-h-tap flex-col gap-1 rounded-xl2 bg-white p-4 text-left ring-1 ring-black/5 active:bg-black/5"
        >
          <span className="text-xl font-semibold">{a.terms.what}</span>
          <span className="text-lg text-muted">{t(`agreement.status.${a.status}`)}</span>
          {a.terms.amount ? <MoneyBadge value={a.terms.amount} /> : null}
        </button>
      ))}
    </Screen>
  );
}
