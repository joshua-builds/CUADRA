/**
 * Validation of a stage plan: how an agreement's total is split into stages.
 *
 * Owner: [J]. Pure functions, no I/O. The result carries issue codes and numbers,
 * never user-facing text: the screens own the wording (see i18n-voice.md).
 *
 * Rules:
 *   - between MIN_STAGES and MAX_STAGES stages;
 *   - every stage has a title, a whole amount of minor units above zero and a
 *     real calendar date, or none;
 *   - every stage uses the same currency as the agreement;
 *   - the amounts add up to the agreement total, to the minor unit. No rounding
 *     and no tolerance: a split that is off by one céntimo is a dispute waiting.
 *
 * Indexes in issues are 0-based positions in the list that was passed in.
 */
import { z } from 'zod';
import { moneySchema } from '@/shared/schemas';
import type { Money, Stage } from '@/shared/types';
import type { StageInput } from './index';
import { sumStages } from './sum';

export const MIN_STAGES = 1;
export const MAX_STAGES = 10;

export type StagePlanIssue =
  | { code: 'invalid_total' }
  | { code: 'stage_count'; count: number }
  | { code: 'invalid_stage'; index: number; field: 'title' | 'amount' | 'dueDate' }
  | { code: 'currency_mismatch'; index: number }
  | { code: 'sum_mismatch'; expected: number; actual: number };

export type StagePlanResult =
  | { ok: true; stages: StageInput[]; total: Money }
  | { ok: false; issues: StagePlanIssue[] };

/** A date that exists on the calendar, not only one that looks like one. */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
  });

const stageInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  amount: moneySchema.refine((m) => m.minorUnits > 0),
  dueDate: isoDate.nullable(),
});

const totalSchema = moneySchema.refine((m) => m.minorUnits > 0);

type StageField = 'title' | 'amount' | 'dueDate';

function fieldOf(path: readonly (string | number)[]): StageField {
  const head = path[0];
  return head === 'title' || head === 'dueDate' ? head : 'amount';
}

export function validateStagePlan(
  stages: readonly StageInput[],
  total: Money,
): StagePlanResult {
  const totalParsed = totalSchema.safeParse(total);
  if (!totalParsed.success) return { ok: false, issues: [{ code: 'invalid_total' }] };

  if (stages.length < MIN_STAGES || stages.length > MAX_STAGES) {
    return { ok: false, issues: [{ code: 'stage_count', count: stages.length }] };
  }

  const issues: StagePlanIssue[] = [];
  const parsed: StageInput[] = [];
  stages.forEach((stage, index) => {
    const result = stageInputSchema.safeParse(stage);
    if (result.success) {
      parsed.push(result.data);
      return;
    }
    const fields = new Set(result.error.issues.map((issue) => fieldOf(issue.path)));
    for (const field of fields) issues.push({ code: 'invalid_stage', index, field });
  });
  if (issues.length > 0) return { ok: false, issues };

  parsed.forEach((stage, index) => {
    if (stage.amount.currency !== totalParsed.data.currency) {
      issues.push({ code: 'currency_mismatch', index });
    }
  });
  if (issues.length > 0) return { ok: false, issues };

  // sumStages wants full Stage objects. Only the amounts matter here.
  const asStages: Stage[] = parsed.map((stage, index) => ({
    id: `plan-${index}`,
    agreementId: 'plan',
    order: index,
    title: stage.title,
    amount: stage.amount,
    status: 'pending',
    dueDate: stage.dueDate,
    simulatedPaymentRef: null,
  }));
  const sum = sumStages(asStages);
  if (sum === null || sum.minorUnits !== totalParsed.data.minorUnits) {
    return {
      ok: false,
      issues: [
        {
          code: 'sum_mismatch',
          expected: totalParsed.data.minorUnits,
          actual: sum?.minorUnits ?? 0,
        },
      ],
    };
  }

  return { ok: true, stages: parsed, total: totalParsed.data };
}

export class StagePlanError extends Error {
  constructor(readonly issues: readonly StagePlanIssue[]) {
    super(`Invalid stage plan: ${issues.map((issue) => issue.code).join(', ')}`);
    this.name = 'StagePlanError';
  }
}

/** Same check, for callers that prefer an exception. Returns the normalised stages. */
export function assertStagePlan(stages: readonly StageInput[], total: Money): StageInput[] {
  const result = validateStagePlan(stages, total);
  if (!result.ok) throw new StagePlanError(result.issues);
  return result.stages;
}
