import type { Stage, StageStatus } from '@/shared/types';

interface StageBarProps {
  stages: readonly Stage[];
  onSelect?: (stageId: string) => void;
}

const DOT: Record<StageStatus, string> = {
  pending: 'bg-black/15',
  in_progress: 'bg-brand',
  delivered: 'bg-brand',
  paid: 'bg-ok',
  disputed: 'bg-danger',
};

/**
 * Horizontal stage tracker for a live agreement.
 *
 * Status is conveyed by colour, label and position together, never by colour
 * alone. See .kiro/steering/ux-accessibility.md.
 */
export default function StageBar({ stages, onSelect }: StageBarProps) {
  const paid = stages.filter((s) => s.status === 'paid').length;

  return (
    <section aria-label="Etapas" className="flex flex-col gap-2">
      <ol className="flex items-stretch gap-1">
        {stages.map((stage) => (
          <li key={stage.id} className="min-w-0 flex-1">
            <button
              type="button"
              onClick={onSelect ? () => onSelect(stage.id) : undefined}
              disabled={!onSelect}
              className="flex w-full flex-col items-start gap-1 rounded-lg p-1 text-left active:bg-black/5"
            >
              <span className={['h-2 w-full rounded-full', DOT[stage.status]].join(' ')} />
              <span className="w-full truncate text-base text-muted">{stage.title}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="text-base text-muted">
        {paid} de {stages.length} etapas pagadas
      </p>
    </section>
  );
}