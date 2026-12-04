/**
 * The live agreement: stages, "Ya terminé" for the worker, "Aprobar" for the client, the
 * simulated payment with its SIM- reference, and the demo banner.
 *
 * Owner: [J]. Screens read and write exclusively through src/features/api.
 */
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import MoneyBadge from '@/components/MoneyBadge';
import Screen, { Action } from '@/components/Screen';
import { api, type Agreement, type AgreementEvent, type Participant, type Stage } from '@/features/api';
import { useTranslation } from '@/i18n';

export default function AgreementLive() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const { agreementId: raw = '' } = useParams();
  const [actor, setActor] = useState(api.demo.currentActor());
  const [doc, setDoc] = useState<Agreement | null>(null);
  const [stages, setStages] = useState<readonly Stage[]>([]);
  const [events, setEvents] = useState<readonly AgreementEvent[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let offs: Array<() => void> = [];
    void api.demo.ensureDemo().then(() => {
      const id = api.demo.resolveId(raw);
      api.demo.actAs(actor);
      try {
        offs = [
          api.demo.watchAgreement(id, setDoc),
          api.demo.watchStages(id, setStages),
          api.demo.watchEvents(id, setEvents),
        ];
      } catch {
        // This person is not part of the agreement (the client before opening the link).
        if (actor === 'client') setActor('worker');
        else navigate('/inicio');
      }
    });
    return () => offs.forEach((off) => off());
  }, [raw, actor, navigate]);

  if (!doc) return null;

  const clientJoined = doc.participantUids.length === 2;
  const role = actor === 'worker' ? 'provider' : 'client';
  const who = t(`constancia.role.${role}`);
  const paid = stages.filter((s) => s.status === 'paid').length;
  const date = doc.terms.deadline ? api.conversation.dateInWords(doc.terms.deadline, locale) : t('constancia.notDefined');

  const proof = (p: Participant) =>
    p.confirmedAt === null
      ? t('constancia.proof.pending', { name: p.displayName })
      : t(p.proofLevel === 'signed' ? 'constancia.proof.signed' : 'constancia.proof.confirmed', { name: p.displayName });

  const run = async (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await fn();
    } finally {
      api.demo.actAs(actor);
      setBusy(null);
    }
  };

  const listen = [
    t(`agreement.status.${doc.status}`),
    doc.terms.what,
    t('agreementLive.paidOf', { paid, total: stages.length }),
    ...stages.map((s) => `${s.title}: ${t(`stage.status.${s.status}`)}`),
    t('constancia.demo'),
  ].join('. ');

  return (
    <Screen
      title={t('agreementLive.title')}
      listenText={listen}
      demoBanner
      footer={
        <Action variant="secondary" onClick={() => navigate('/inicio')}>
          {t('agreementLive.back')}
        </Action>
      }
    >
      <div className="flex flex-col gap-2 rounded-xl2 bg-brand/5 p-3">
        <p className="text-lg font-semibold">{t('agreementLive.actingAs', { who })}</p>
        <div className="grid grid-cols-2 gap-2">
          <Action variant={actor === 'worker' ? 'primary' : 'secondary'} onClick={() => setActor('worker')}>
            {t('constancia.role.provider')}
          </Action>
          <Action variant={actor === 'client' ? 'primary' : 'secondary'} onClick={() => setActor('client')} disabled={!clientJoined}>
            {t('constancia.role.client')}
          </Action>
        </div>
      </div>

      <section className="flex flex-col gap-2 rounded-xl2 bg-white p-4 ring-1 ring-black/5">
        <p className="text-lg font-semibold">{t(`agreement.status.${doc.status}`)}</p>
        <p className="text-xl">{doc.terms.what}</p>
        {doc.terms.amount ? <MoneyBadge value={doc.terms.amount} withWords size="lg" /> : null}
        <p className="text-lg">
          <span className="text-muted">{t('catalog.field.plazo')}: </span>
          {date}
        </p>
      </section>

      {doc.status === 'invited' && actor === 'worker' ? (
        <Action variant="secondary" onClick={() => navigate(`/nuevo/${doc.id}/invitar`)}>
          {t('agreementLive.inviteAgain')}
        </Action>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">
          {t('agreementLive.stages')} · {t('agreementLive.paidOf', { paid, total: stages.length })}
        </h2>
        {doc.status !== 'active' ? <p className="text-lg text-muted">{t('agreementLive.notActive')}</p> : null}
        {stages.map((s, i) => (
          <article key={s.id} className="flex flex-col gap-2 rounded-xl2 bg-white p-4 ring-1 ring-black/5" data-status={s.status}>
            <div className="flex items-start justify-between gap-2">
              <p className="text-lg font-semibold">
                {i + 1}. {s.title}
              </p>
              <MoneyBadge value={s.amount} />
            </div>
            <p className={['text-lg font-semibold', s.status === 'paid' ? 'text-ok' : s.status === 'delivered' ? 'text-amber-700' : 'text-muted'].join(' ')}>
              {s.status === 'paid' ? '✔ ' : s.status === 'delivered' ? '⏳ ' : '○ '}
              {t(`stage.status.${s.status}`)}
            </p>
            {s.simulatedPaymentRef ? <p className="text-base text-muted">{t('agreementLive.paidRef', { ref: s.simulatedPaymentRef })}</p> : null}
            {doc.status === 'active' && actor === 'worker' && (s.status === 'pending' || s.status === 'in_progress') ? (
              <Action onClick={() => run(s.id, () => api.demo.finishStage(s.id, s.status))} disabled={busy !== null}>
                🔨 {t('agreementLive.finish')}
              </Action>
            ) : null}
            {doc.status === 'active' && actor === 'client' && s.status === 'delivered' ? (
              <Action onClick={() => run(s.id, () => api.demo.approveStage(s.id))} disabled={busy !== null}>
                💵 {t('agreementLive.approve')}
              </Action>
            ) : null}
            {doc.status === 'active' && actor === 'worker' && s.status === 'delivered' ? (
              <p className="text-base text-muted">{t('agreementLive.waitingClient')}</p>
            ) : null}
            {doc.status === 'active' && actor === 'client' && (s.status === 'pending' || s.status === 'in_progress') ? (
              <p className="text-base text-muted">{t('agreementLive.waitingWorker')}</p>
            ) : null}
          </article>
        ))}
      </section>

      <section className="flex flex-col gap-2 rounded-xl2 bg-white p-4 ring-1 ring-black/5">
        <p className="text-lg">{proof(doc.participants.provider)}</p>
        <p className="text-lg">{proof(doc.participants.client)}</p>
        <p className="text-lg">
          <span className="font-semibold">{t('constancia.seal.label')}: </span>
          <span className="font-mono">{api.demo.sealShort(doc.contentHash)}</span>
        </p>
        <p className="text-base text-muted">{t('constancia.seal.explain')}</p>
        <p className="rounded-xl2 bg-brand/5 p-3 text-lg">{t('constancia.notice')}</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">{t('agreementLive.timeline')}</h2>
        <ol className="flex flex-col gap-2">
          {[...events].reverse().map((e) => (
            <li key={e.id} className="rounded-xl2 bg-white p-3 text-lg ring-1 ring-black/5">
              {e.summary}
            </li>
          ))}
        </ol>
      </section>
    </Screen>
  );
}
