import { useEffect, useState } from 'react';
import { useTranslation } from '@/i18n';

/** Shown only while the phone has no signal. Everything in the demo keeps working. */
export default function OfflineNote() {
  const { t } = useTranslation();
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  if (online) return null;
  return (
    <p role="status" className="print:hidden rounded-xl2 bg-amber-100 p-3 text-base font-semibold text-amber-900">
      {t('common.offline')}
    </p>
  );
}
