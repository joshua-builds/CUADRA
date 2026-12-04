import { useNavigate } from 'react-router-dom';
import AppShell from '@/components/AppShell';
import BigButton from '@/components/BigButton';
import MoneyBadge from '@/components/MoneyBadge';
import { listAgreements } from '@/features/demo/store';
import { useTranslation } from '@/i18n';

/** The agreements kept on this phone, and the way back to Cuadrito. Owner: [J]. */
export default function Home() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const list = listAgreements();

  return (
    <AppShell>
      <h1 className="text-2xl font-extrabold text-ink">{t('demo.home.title')}</h1>
      {list.length === 0 ? <p className="glass-panel rounded-xl2 p-4 text-xl text-ink">{t('demo.home.empty')}</p> : null}
      {list.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => navigate(`/acuerdo/${a.id}`)}
          className="glass-panel flex min-h-tap flex-col items-start gap-1 rounded-xl2 p-4 text-left"
        >
          <span className="text-xl font-semibold text-ink">{a.terms.what}</span>
          <span className="text-lg text-muted">{t(`demo.status.${a.status}`)}</span>
          {a.terms.amount ? <MoneyBadge value={a.terms.amount} /> : null}
        </button>
      ))}
      <div className="mt-auto">
        <BigButton onClick={() => navigate('/nuevo')}>{t('demo.home.new')}</BigButton>
      </div>
    </AppShell>
  );
}
