/**
 * The only module screens are allowed to import for data.
 *
 * Owner: [R]. Everything in src/app and src/components goes through this facade.
 * Two reasons, both practical:
 *
 *   1. Screens stay testable without Firebase running.
 *   2. The offline queue, the hash chain and the transition guard are applied in
 *      one place, so no screen can accidentally skip them.
 *
 * A direct Firebase import outside src/features is a review blocker.
 * See .kiro/steering/architecture.md.
 */
import * as agreements from '../agreements';
import * as confirmation from '../confirmation';
import * as consent from '../consent';
import * as demo from '../demo';
import * as conversation from '../conversation';
import * as record from '../record';
import * as session from '../session';
import * as recording from '../recording';
import * as stages from '../stages';
import * as timeline from '../timeline';

export const api = {
  agreements,
  stages,
  record,
  consent,
  recording,
  confirmation,
  timeline,
  conversation,
  session,
  demo,
} as const;

export type Api = typeof api;

/** Types the screens need, so they never import below this facade. */
export type { Agreement, AgreementEvent, Money, Participant, Stage } from '@/shared/types';
export type { Conversation, ConversationState, Note } from '../conversation';

/** Thrown when a write was accepted locally but has not reached the server yet. */
export class QueuedOfflineError extends Error {
  constructor(readonly localId: string) {
    super('Change saved on this device and queued for sync.');
    this.name = 'QueuedOfflineError';
  }
}