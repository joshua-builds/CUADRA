import { describe, expect, it } from 'vitest';
import {
  AGREEMENT_TRANSITIONS,
  STAGE_TRANSITIONS,
  TERMINAL_AGREEMENT_STATES,
  canTransition,
} from '@/shared/transitions';

describe('agreement state machine', () => {
  const states = Object.keys(AGREEMENT_TRANSITIONS);

  it('only points at states that exist', () => {
    for (const [from, targets] of Object.entries(AGREEMENT_TRANSITIONS)) {
      for (const to of targets) {
        expect(states, `${from} -> ${to}`).toContain(to);
      }
    }
  });

  it('has no way out of a terminal state', () => {
    for (const state of TERMINAL_AGREEMENT_STATES) {
      expect(AGREEMENT_TRANSITIONS[state]).toEqual([]);
    }
  });

  it('cannot skip signing or the counterpart', () => {
    expect(canTransition('draft', 'active')).toBe(false);
    expect(canTransition('in_review', 'invited')).toBe(false);
    expect(canTransition('signed', 'active')).toBe(false);
  });

  it('does not let a stage jump from pending to paid', () => {
    expect(STAGE_TRANSITIONS.pending).not.toContain('paid');
  });
});
