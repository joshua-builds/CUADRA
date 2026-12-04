/**
 * The other person's screen, reached from the link. One tap: "Sí, estoy de acuerdo".
 * A discreet way out, always there: "No quiero confirmar", with no reason asked.
 *
 * Owner: [J]. Screens read and write exclusively through src/features/api.
 */
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import MoneyBadge from '@/components/MoneyBadge';
import Screen, { Action } from '@/components/Screen';
import { api, type Agreement } from '@/features/api';
import { useTranslation } from '@/i18n';

export default function ConfirmFromLink() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const { inviteToken = '' } = useParams();
  const [doc, setDoc] = useState<Agreement | null | undefined>(undefined);
  const [result, setResult] = useState<'confirmed' | 'declined' | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api.demo.openAsClient(inviteToken).then(setDoc, () => setDoc(null));
  }, [inviteToken]);

  if (doc === undefined) return null;
  if (doc === null || (doc.status !== 'invited' && result === null)) {
    return (
      <Screen title={t('confirmFromLink.title')} listenText={t('confirmFromLink.expired')}>
        <p className="text-xl">{t('confirmFromLink.expired')}</p>
        {doc ? <Action onClick={() => navigate(`/acuerdo/${doc.id}`)}>{t('confirmFromLink.seeAgreement')}</Action> : null}
      </Screen>
    );
  }

  const creator = doc.participants.provider.uid === doc.createdBy ? doc.participants.provider : doc.participants.client;
  const date = doc.terms.deadline ? api.conversation.dateInWords(doc.terms.deadline, locale) : t('constancia.notDefined');
  const price = doc.terms.amount ? api.demo.moneyText(doc.terms.amount) : null;
  const summary = [
    t('confirmFromLink.intro', { name: creator.displayName }),
    t('constancia.summary.job', { provider: doc.participants.provider.displayName, client: doc.participants.client.displayName, what: doc.terms.what }),
    price ? t('constancia.summary.price', price) : t('constancia.summary.priceMissing'),
    doc.terms.deadline ? t('constancia.summary.date', { date }) : t('constancia.summary.dateMissing'),
  ];

  if (result) {
    const msg = result === 'confirmed' ? t('confirmFromLink.done') : t('confirmFromLink.declinedDone');
    return (
      <Screen title={t('confirmFromLink.title')} listenText={msg} demoBanner={result === 'confirmed'}>
        <p className="text-2xl font-semibold">{msg}</p>
        <Action onClick={() => navigate(`/acuerdo/${doc.id}`)}>{t('confirmFromLink.seeAgreement')}</Action>
      </Screen>
    );
  }

  const act = async (kind: 'confirmed' | 'declined') => {
    setBusy(true);
    try {
      if (kind === 'confirmed') await api.demo.confirmAs(doc.id);
      else await api.demo.declineAs(doc.id);
      setResult(kind);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      title={t('confirmFromLink.title')}
      listenText={[...summary, t('constancia.notice'), t('confirmFromLink.free')].join(' ')}
      footer={
        <>
          <Action onClick={() => act('confirmed')} disabled={busy}>
            ✅ {t('confirmFromLink.agree')}
          </Action>
          <Action variant="quiet" onClick={() => act('declined')} disabled={busy}>
            {t('confirmFromLink.disagree')}
          </Action>
        </>
      }
    >
      <section className="flex flex-col gap-3 rounded-xl2 bg-white p-4 ring-1 ring-black/5">
        {summary.map((s) => (
          <p key={s} className="text-xl">
            {s}
          </p>
        ))}
        {doc.terms.amount ? <MoneyBadge value={doc.terms.amount} withWords size="lg" /> : null}
      </section>
      <p className="text-lg">{t('constancia.proof.signed', { name: creator.displayName })}</p>
      <p className="rounded-xl2 bg-brand/5 p-3 text-lg">{t('constancia.notice')}</p>
      <p className="text-lg text-muted">{t('confirmFromLink.free')}</p>
    </Screen>
  );
}
