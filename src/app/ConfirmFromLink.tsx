import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import AppShell from '@/components/AppShell';
import BigButton from '@/components/BigButton';
import MoneyBadge from '@/components/MoneyBadge';
import OfflineNote from '@/components/OfflineNote';
import { api } from '@/features/api';
import { answerFromLink, getAgreementByToken } from '@/features/demo/store';
import { useTranslation } from '@/i18n';

/**
 * The other person's screen, reached from the link. One tap to agree, and a discreet way
 * out with no reason asked. Owner: [J].
 */
export default function ConfirmFromLink() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const { inviteToken = '' } = useParams();
  const [doc, setDoc] = useState(() => getAgreementByToken(inviteToken));
  const [result, setResult] = useState<'confirmed' | 'declined' | null>(null);

  if (!doc || (doc.status !== 'invited' && result === null)) {
    return (
      <AppShell>
        <h1 className="text-2xl font-extrabold text-ink">{t('confirmFromLink.title')}</h1>
        <p className="glass-panel rounded-xl2 p-4 text-xl text-ink">{t('confirmFromLink.expired')}</p>
        {doc ? <BigButton onClick={() => navigate(`/acuerdo/${doc.id}`)}>{t('confirmFromLink.seeAgreement')}</BigButton> : null}
      </AppShell>
    );
  }

  if (result) {
    return (
      <AppShell>
        <h1 className="text-2xl font-extrabold text-ink">{t('confirmFromLink.title')}</h1>
        <p className="glass-panel rounded-xl2 p-4 text-xl font-semibold text-ink">
          {result === 'confirmed' ? t('demo.link.confirmed') : t('demo.link.declined')}
        </p>
        <div className="mt-auto">
          <BigButton onClick={() => navigate(`/acuerdo/${doc.id}`)}>{t('demo.link.open')}</BigButton>
        </div>
      </AppShell>
    );
  }

  const name = doc.creatorName || t('demo.link.someone');
  const date = doc.terms.deadline ? api.conversation.dateInWords(doc.terms.deadline, locale) : t('constancia.notDefined');

  const answer = (agree: boolean) => {
    const next = answerFromLink(inviteToken, agree);
    if (next) setDoc(next);
    setResult(agree ? 'confirmed' : 'declined');
  };

  return (
    <AppShell>
      <h1 className="text-2xl font-extrabold text-ink">{t('confirmFromLink.title')}</h1>
      <OfflineNote />
      <p className="text-xl text-ink">{t('demo.link.intro', { name })}</p>
      <section className="glass-panel flex flex-col gap-3 rounded-xl2 p-4">
        <p className="text-xl font-bold text-ink">{doc.terms.what}</p>
        {doc.terms.amount ? <MoneyBadge value={doc.terms.amount} withWords size="lg" /> : null}
        <p className="text-lg text-ink">
          <span className="text-muted">{t('demo.field.deadline')}: </span>
          {date}
        </p>
      </section>
      <p className="glass-panel rounded-xl2 p-3 text-lg text-ink">{t('constancia.notice')}</p>
      <p className="text-lg text-muted">{t('confirmFromLink.free')}</p>
      <div className="mt-auto flex flex-col gap-3">
        <BigButton onClick={() => answer(true)}>{t('confirmFromLink.agree')}</BigButton>
        <BigButton variant="secondary" onClick={() => answer(false)}>
          {t('demo.link.noConfirm')}
        </BigButton>
      </div>
    </AppShell>
  );
}
