/**
 * Agreement lifecycle.
 *
 * Owner: [R]. Every status change passes through assertTransition before it is
 * written, and the same table is enforced again in firestore.rules. The client
 * check is for a good error message; the rules check is the one that matters.
 */
import type { Agreement, AgreementStatus, DraftTerms, Role } from '@/shared/types';
import { assertTransition } from '@/shared/transitions';
import { computeContentHash as computeHash } from './contentHash';

export interface CreateAgreementInput {
  terms: DraftTerms;
  creatorRole: Role;
  counterpartName: string;
}

export async function create(_input: CreateAgreementInput): Promise<Agreement> {
  throw new Error('Not implemented: .kiro/specs/record-creation/tasks.md');
}

export async function get(_id: string): Promise<Agreement | null> {
  throw new Error('Not implemented: .kiro/specs/record-creation/tasks.md');
}

/** Live list for the Home screen, newest first. */
export function subscribeToMine(
  _uid: string,
  _onChange: (agreements: readonly Agreement[]) => void,
): () => void {
  throw new Error('Not implemented: .kiro/specs/record-creation/tasks.md');
}

export async function updateTerms(_id: string, _terms: DraftTerms): Promise<Agreement> {
  // Rejected once the agreement is signed: the content hash is fixed from then on.
  throw new Error('Not implemented: .kiro/specs/record-creation/tasks.md');
}

export async function transition(
  id: string,
  from: AgreementStatus,
  to: AgreementStatus,
): Promise<Agreement> {
  assertTransition(from, to);
  throw new Error(`Not implemented: transition ${id} ${from} -> ${to}`);
}

/**
 * SHA-256 over the canonically serialised terms. Key order and number formatting
 * are fixed, otherwise the same agreement would hash differently on two phones.
 */
export async function computeContentHash(terms: DraftTerms): Promise<string> {
  return computeHash(terms);
}