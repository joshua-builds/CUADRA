import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AGREEMENT_TRANSITIONS,
  IMMUTABLE_TERMS_STATES,
  STAGE_TRANSITIONS,
  TERMINAL_AGREEMENT_STATES,
} from '@/shared/transitions';
import { agreementSchema } from '@/shared/schemas';

/**
 * Every table is written twice: once in TypeScript for the client and once in
 * firestore.rules for enforcement. Two copies drift, so this test reads the rules file and
 * compares them in BOTH directions: nothing the client knows may be missing from the rules,
 * and nothing the rules allow may be unknown to the client. It needs no emulator, so it runs
 * with `npm test` and in CI.
 */

type Table = Record<string, string[]>;

const rules = readFileSync('firestore.rules', 'utf8');

/** The body of `function name(...) { ... }`, up to the first closing brace at its own indent. */
function functionBody(name: string): string {
  const start = rules.indexOf(`function ${name}(`);
  if (start === -1) throw new Error(`function ${name} not found in firestore.rules`);
  const open = rules.indexOf('{', start);
  const indent = /^( *)/.exec(rules.slice(rules.lastIndexOf('\n', start) + 1))?.[1] ?? '';
  const close = rules.indexOf(`\n${indent}}`, open);
  if (close === -1) throw new Error(`function ${name} is not closed`);
  return rules.slice(open, close);
}

function quoted(text: string): string[] {
  return [...text.matchAll(/'([^']+)'/g)].map((m) => m[1] as string);
}

/** Reads `'state': ['a', 'b'],` lines from a function that returns a map literal. */
function tableFromRules(name: string): Table {
  const table: Table = {};
  for (const m of functionBody(name).matchAll(/'(\w+)':\s*\[([^\]]*)\]/g)) {
    table[m[1] as string] = quoted(m[2] as string);
  }
  return table;
}

function listFromRules(name: string): string[] {
  const m = /\[([^\]]*)\]/.exec(functionBody(name));
  if (!m) throw new Error(`no list in function ${name}`);
  return quoted(m[1] as string);
}

function toTable(source: Readonly<Record<string, readonly string[]>>): Table {
  return Object.fromEntries(Object.entries(source).map(([k, v]) => [k, [...v]]));
}

/** Every difference between two tables, in both directions. Empty means identical. */
export function diffTables(clientTable: Table, rulesTable: Table): string[] {
  const problems: string[] = [];
  const states = new Set([...Object.keys(clientTable), ...Object.keys(rulesTable)]);
  for (const state of [...states].sort()) {
    const client = clientTable[state];
    const server = rulesTable[state];
    if (client === undefined) problems.push(`state "${state}" is in the rules but not in the client`);
    else if (server === undefined) problems.push(`state "${state}" is in the client but not in the rules`);
    else {
      for (const to of client) {
        if (!server.includes(to)) problems.push(`"${state}" -> "${to}" is in the client but not in the rules`);
      }
      for (const to of server) {
        if (!client.includes(to)) problems.push(`"${state}" -> "${to}" is in the rules but not in the client`);
      }
    }
  }
  return problems;
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

describe('the comparison itself', () => {
  const base: Table = { a: ['b'], b: [] };

  it('accepts identical tables', () => {
    expect(diffTables(base, { a: ['b'], b: [] })).toEqual([]);
  });

  it('finds a destination the rules do not have', () => {
    expect(diffTables({ a: ['b', 'c'], b: [], c: [] }, { a: ['b'], b: [], c: [] })).toEqual([
      '"a" -> "c" is in the client but not in the rules',
    ]);
  });

  it('finds a destination the client does not know', () => {
    expect(diffTables(base, { a: ['b', 'a'], b: [] })).toEqual([
      '"a" -> "a" is in the rules but not in the client',
    ]);
  });

  it('finds a state on one side only', () => {
    expect(diffTables(base, { a: ['b'], b: [], z: [] })).toEqual([
      'state "z" is in the rules but not in the client',
    ]);
    expect(diffTables({ ...base, z: [] }, { a: ['b'], b: [] })).toEqual([
      'state "z" is in the client but not in the rules',
    ]);
  });
});

describe('agreement transitions', () => {
  it('match src/shared/transitions.ts in both directions', () => {
    expect(diffTables(toTable(AGREEMENT_TRANSITIONS), tableFromRules('allowedNext'))).toEqual([]);
  });

  it('are read from the rules, not empty', () => {
    expect(Object.keys(tableFromRules('allowedNext')).length).toBe(Object.keys(AGREEMENT_TRANSITIONS).length);
  });

  it('list the same statuses where the shape is validated', () => {
    const shape = /d\.status in\s*\[([^\]]*)\]/.exec(functionBody('validShape'));
    expect(sameSet(quoted(shape?.[1] ?? ''), Object.keys(AGREEMENT_TRANSITIONS))).toBe(true);
  });

  it('freeze the terms in the same states', () => {
    expect(sameSet(listFromRules('termsFrozen'), IMMUTABLE_TERMS_STATES)).toBe(true);
  });

  it('treat the same states as final', () => {
    expect(sameSet(listFromRules('isTerminal'), TERMINAL_AGREEMENT_STATES)).toBe(true);
  });
});

describe('stage transitions', () => {
  it('match src/shared/transitions.ts in both directions', () => {
    expect(diffTables(toTable(STAGE_TRANSITIONS), tableFromRules('allowedNextStage'))).toEqual([]);
  });
});

describe('agreement fields', () => {
  it('are the ones the schema stores, so a field cannot exist on one side only', () => {
    // `id` is the document id, not a stored field.
    const schemaKeys = Object.keys(agreementSchema.shape).filter((k) => k !== 'id');
    const ruleKeys = quoted(functionBody('agreementKeys'));
    expect(ruleKeys.filter((k) => !schemaKeys.includes(k))).toEqual([]);
    expect(schemaKeys.filter((k) => !ruleKeys.includes(k))).toEqual([]);
  });
});
