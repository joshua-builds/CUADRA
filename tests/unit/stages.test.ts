import { describe, expect, it } from 'vitest';
import {
  MAX_STAGES,
  StagePlanError,
  assertStagePlan,
  validateStagePlan,
  type StagePlanIssue,
} from '@/features/stages/validation';
import type { StageInput } from '@/features/stages';
import type { Money } from '@/shared/types';

const pen = (minorUnits: number): Money => ({ minorUnits, currency: 'PEN' });
const stage = (minorUnits: number, extra: Partial<StageInput> = {}): StageInput => ({
  title: 'Etapa',
  amount: pen(minorUnits),
  dueDate: null,
  ...extra,
});

function issuesOf(stages: readonly StageInput[], total: Money): StagePlanIssue[] {
  const result = validateStagePlan(stages, total);
  if (result.ok) throw new Error('Expected the plan to be rejected.');
  return result.issues;
}

describe('validateStagePlan: accepted plans', () => {
  it('accepts one stage equal to the total', () => {
    const result = validateStagePlan([stage(100_000)], pen(100_000));
    expect(result.ok).toBe(true);
  });

  it('accepts several stages that add up exactly', () => {
    const stages = [stage(50_000), stage(30_000), stage(20_000)];
    const result = validateStagePlan(stages, pen(100_000));
    expect(result).toMatchObject({ ok: true, total: pen(100_000) });
  });

  it('accepts the maximum number of stages', () => {
    const stages = Array.from({ length: MAX_STAGES }, () => stage(1_000));
    expect(validateStagePlan(stages, pen(MAX_STAGES * 1_000)).ok).toBe(true);
  });

  it('accepts USD when the total is USD', () => {
    const usd = (minorUnits: number): StageInput => ({
      title: 'Etapa',
      amount: { minorUnits, currency: 'USD' },
      dueDate: null,
    });
    const result = validateStagePlan([usd(500), usd(500)], { minorUnits: 1_000, currency: 'USD' });
    expect(result.ok).toBe(true);
  });

  it('accepts real due dates and null', () => {
    const stages = [
      stage(500, { dueDate: '2025-12-20' }),
      stage(500, { dueDate: '2028-02-29' }),
      stage(500, { dueDate: null }),
    ];
    expect(validateStagePlan(stages, pen(1_500)).ok).toBe(true);
  });

  it('returns trimmed titles without changing the input', () => {
    const input = [stage(1_000, { title: '  Cimientos  ' })];
    const result = validateStagePlan(input, pen(1_000));
    expect(result.ok && result.stages[0]?.title).toBe('Cimientos');
    expect(input[0]?.title).toBe('  Cimientos  ');
  });
});

describe('validateStagePlan: number of stages', () => {
  it('rejects an empty plan', () => {
    expect(issuesOf([], pen(1_000))).toEqual([{ code: 'stage_count', count: 0 }]);
  });

  it('rejects more than the maximum', () => {
    const stages = Array.from({ length: MAX_STAGES + 1 }, () => stage(100));
    expect(issuesOf(stages, pen((MAX_STAGES + 1) * 100))).toEqual([
      { code: 'stage_count', count: MAX_STAGES + 1 },
    ]);
  });
});

describe('validateStagePlan: the sum', () => {
  it('rejects a sum that falls short, and reports both numbers', () => {
    expect(issuesOf([stage(40_000), stage(50_000)], pen(100_000))).toEqual([
      { code: 'sum_mismatch', expected: 100_000, actual: 90_000 },
    ]);
  });

  it('rejects a sum that goes over', () => {
    expect(issuesOf([stage(60_000), stage(50_000)], pen(100_000))).toEqual([
      { code: 'sum_mismatch', expected: 100_000, actual: 110_000 },
    ]);
  });

  it('rejects a single minor unit of difference', () => {
    expect(issuesOf([stage(33_333), stage(33_333), stage(33_333)], pen(100_000))).toEqual([
      { code: 'sum_mismatch', expected: 100_000, actual: 99_999 },
    ]);
  });

  it('does not depend on the order of the stages', () => {
    expect(validateStagePlan([stage(20), stage(70), stage(10)], pen(100)).ok).toBe(true);
    expect(validateStagePlan([stage(10), stage(20), stage(70)], pen(100)).ok).toBe(true);
  });
});

describe('validateStagePlan: the total', () => {
  it('rejects a total of zero', () => {
    expect(issuesOf([stage(100)], pen(0))).toEqual([{ code: 'invalid_total' }]);
  });

  it('rejects a total that is not a whole number of minor units', () => {
    expect(issuesOf([stage(100)], pen(100.5))).toEqual([{ code: 'invalid_total' }]);
    expect(issuesOf([stage(100)], pen(Number.NaN))).toEqual([{ code: 'invalid_total' }]);
    expect(issuesOf([stage(100)], pen(-100))).toEqual([{ code: 'invalid_total' }]);
  });

  it('rejects an unknown currency', () => {
    const total = { minorUnits: 100, currency: 'EUR' } as unknown as Money;
    expect(issuesOf([stage(100)], total)).toEqual([{ code: 'invalid_total' }]);
  });
});

describe('validateStagePlan: each stage', () => {
  it('rejects an amount of zero, naming the stage', () => {
    expect(issuesOf([stage(1_000), stage(0)], pen(1_000))).toEqual([
      { code: 'invalid_stage', index: 1, field: 'amount' },
    ]);
  });

  it('rejects negative, fractional and non-finite amounts', () => {
    for (const minorUnits of [-1, 10.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(issuesOf([stage(minorUnits)], pen(1_000)), String(minorUnits)).toEqual([
        { code: 'invalid_stage', index: 0, field: 'amount' },
      ]);
    }
  });

  it('rejects an empty or blank title', () => {
    expect(issuesOf([stage(1_000, { title: '   ' })], pen(1_000))).toEqual([
      { code: 'invalid_stage', index: 0, field: 'title' },
    ]);
  });

  it('rejects a title that is too long', () => {
    expect(issuesOf([stage(1_000, { title: 'a'.repeat(201) })], pen(1_000))).toEqual([
      { code: 'invalid_stage', index: 0, field: 'title' },
    ]);
  });

  it('rejects dates that are malformed or do not exist', () => {
    for (const dueDate of ['20/12/2025', '2025-13-01', '2025-02-30', '2027-02-29', '']) {
      expect(issuesOf([stage(1_000, { dueDate })], pen(1_000)), dueDate).toEqual([
        { code: 'invalid_stage', index: 0, field: 'dueDate' },
      ]);
    }
  });

  it('reports every bad stage, not only the first', () => {
    const issues = issuesOf(
      [stage(0), stage(500), stage(500, { title: '' })],
      pen(1_000),
    );
    expect(issues).toEqual([
      { code: 'invalid_stage', index: 0, field: 'amount' },
      { code: 'invalid_stage', index: 2, field: 'title' },
    ]);
  });

  it('does not report a sum mismatch while a stage is invalid', () => {
    const issues = issuesOf([stage(0), stage(500)], pen(1_000));
    expect(issues.every((issue) => issue.code === 'invalid_stage')).toBe(true);
  });
});

describe('validateStagePlan: currency', () => {
  it('rejects a stage in another currency than the total', () => {
    const mixed: StageInput[] = [
      stage(500),
      { title: 'Etapa', amount: { minorUnits: 500, currency: 'USD' }, dueDate: null },
    ];
    expect(issuesOf(mixed, pen(1_000))).toEqual([{ code: 'currency_mismatch', index: 1 }]);
  });

  it('never adds amounts of different currencies together', () => {
    const mixed: StageInput[] = [
      { title: 'A', amount: { minorUnits: 500, currency: 'USD' }, dueDate: null },
      { title: 'B', amount: { minorUnits: 500, currency: 'PEN' }, dueDate: null },
    ];
    const result = validateStagePlan(mixed, pen(1_000));
    expect(result.ok).toBe(false);
  });
});

describe('assertStagePlan', () => {
  it('returns the normalised stages when the plan is valid', () => {
    const stages = assertStagePlan([stage(1_000, { title: ' A ' })], pen(1_000));
    expect(stages[0]?.title).toBe('A');
  });

  it('throws StagePlanError with the issues', () => {
    try {
      assertStagePlan([stage(100)], pen(1_000));
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(StagePlanError);
      expect((error as StagePlanError).issues).toEqual([
        { code: 'sum_mismatch', expected: 1_000, actual: 100 },
      ]);
    }
  });
});
