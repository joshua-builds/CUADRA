import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import BigButton from '@/components/BigButton';
import Cuadrito from '@/components/Cuadrito';
import { getSessionName, setSessionName } from '@/features/demo/store';
import { checkNickname, NICKNAME_MESSAGE } from '@/features/session';
import { useTranslation } from '@/i18n';

/**
 * Welcome screen.
 *
 * First run. Cuadrito says hello, asks for a nickname and offers a single action. No
 * sign-up wall, no permission is requested here.
 *
 * Owner: [J]. Demonstration build: the nickname is kept on this device only.
 */
export default function Welcome() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [name, setName] = useState(getSessionName() ?? '');
  const [error, setError] = useState<string | null>(null);

  const start = () => {
    const check = checkNickname(name);
    if (!check.ok) {
      setError(t(NICKNAME_MESSAGE[check.reason]));
      return;
    }
    setSessionName(check.value);
    navigate('/nuevo');
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 p-4">
      <p role="note" className="rounded-xl2 bg-brand/10 p-3 text-base text-brand-ink">
        {t('constancia.demo')}
      </p>
      <div className="flex flex-col items-center gap-3 pt-2 text-center">
        <Cuadrito size={132} />
        <h1 className="text-3xl font-semibold text-ink">{t('welcome.title')}</h1>
        <p className="text-lg text-muted">{t('welcome.subtitle')}</p>
      </div>

      <label className="flex flex-col gap-2">
        <span className="text-lg font-medium text-ink">{t('session.nickname.label')}</span>
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          autoComplete="off"
          aria-describedby="nick-hint"
          className="min-h-tap rounded-xl2 bg-white px-4 text-xl text-ink ring-1 ring-inset ring-black/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
        />
        <span id="nick-hint" className="text-base text-muted">
          {t('session.nickname.hint')}
        </span>
        {error ? (
          <span role="alert" className="text-base font-medium text-danger">
            {error}
          </span>
        ) : null}
      </label>

      <BigButton onClick={start}>{t('welcome.start')}</BigButton>
      <Link to="/acerca" className="py-3 text-center text-lg font-medium text-brand underline">
        {t('about.title')}
      </Link>
    </main>
  );
}
