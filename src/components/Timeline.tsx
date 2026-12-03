import type { AgreementEvent } from '@/shared/types';

interface TimelineProps {
  events: readonly AgreementEvent[];
}

/**
 * Append-only history of an agreement.
 *
 * Nothing here can be edited or removed from the interface. The timeline is the
 * part a third party would look at, so a correction is a new entry that refers
 * to the old one, never an overwrite.
 */
export default function Timeline({ events }: TimelineProps) {
  if (events.length === 0) {
    return <p className="text-base text-muted">Todavía no hay movimientos.</p>;
  }

  return (
    <ol className="flex flex-col gap-3">
      {events.map((event) => (
        <li key={event.id} className="flex gap-3">
          <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-base font-medium text-ink">{event.summary}</p>
            <p className="text-base text-muted">
              <time dateTime={new Date(event.certifiedAt ?? event.declaredAt).toISOString()}>
                {new Date(event.certifiedAt ?? event.declaredAt).toLocaleString('es-PE')}
              </time>
              {event.certifiedAt ? null : ' · hora del teléfono, sin certificar'}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}