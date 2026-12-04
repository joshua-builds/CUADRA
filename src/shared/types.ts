/**
 * Domain types for Cuadra.
 *
 * Owner: [R]. This file is the contract between the screens, the feature modules
 * and the security rules. Changing it means updating firestore.rules and the
 * rules tests in the same pull request.
 */

export type Role = 'provider' | 'client';

/**
 * How strongly a participant was identified. The record states its own level in
 * plain words, because a user must never believe they hold more proof than they
 * do. See .kiro/steering/product-rules.md.
 */
export type ProofLevel =
  /** Single-use link delivered over WhatsApp. Proves the link was opened, not who opened it. */
  | 'confirmed'
  /** Device passkey unlocked by the registered biometric. */
  | 'signed'
  /** Passkey plus DNI capture and a liveness selfie. Out of MVP scope. */
  | 'reinforced'
  /** The above plus biometric validation against RENIEC. Requires an agreement. */
  | 'verified';

export type Currency = 'PEN' | 'USD';

/**
 * An amount of money.
 *
 * Stored as an integer number of minor units (céntimos) and never as a float,
 * because a rounding error in this product is a dispute.
 */
export interface Money {
  readonly minorUnits: number;
  readonly currency: Currency;
}

export type AgreementStatus =
  /** Creator has started but captured nothing binding yet. */
  | 'draft'
  /** Creator accepted the data notice. Required before any capture. */
  | 'consented'
  /** Voice note and photos captured. */
  | 'recorded'
  /** Structured terms drafted, awaiting the creator's correction. */
  | 'in_review'
  /** Creator signed with their fingerprint. The content hash is now fixed. */
  | 'signed'
  /** Invite link issued to the counterpart. */
  | 'invited'
  /** Both sides confirmed. Stages may now run. */
  | 'active'
  /** Counterpart explicitly refused. Terminal, and kept as evidence. */
  | 'declined'
  /** Invite link ran out before anyone confirmed. */
  | 'expired'
  /** All stages settled. */
  | 'completed'
  /** Either side raised a problem. */
  | 'disputed'
  /** Withdrawn by the creator before the counterpart confirmed. */
  | 'cancelled';

export type StageStatus = 'pending' | 'in_progress' | 'delivered' | 'paid' | 'disputed';

export interface Participant {
  readonly uid: string | null;
  readonly role: Role;
  /** Display name as typed by the creator. Not a verified legal name. */
  readonly displayName: string;
  /** E.164. Stored hashed for the counterpart until they confirm. */
  readonly phoneHash: string | null;
  readonly proofLevel: ProofLevel;
  readonly confirmedAt: number | null;
}

/** The terms a user dictates, before any of it is binding. */
export interface DraftTerms {
  what: string;
  amount: Money | null;
  deadline: string | null;
  includes: string[];
  excludes: string[];
  place: string | null;
}

export interface Agreement {
  readonly id: string;
  readonly status: AgreementStatus;
  readonly terms: DraftTerms;
  /**
   * Keyed by role, not a list. The counterpart joins through a link and cannot read the
   * agreement first, so the join has to be a dot-path update of one entry
   * (`participants.client.uid`), which an array cannot express. The creator holds
   * whichever role `createdBy` matches. The other entry has `uid: null` until the join.
   */
  readonly participants: Readonly<Record<Role, Participant>>;
  /** Denormalised for querying. Mirrors the non-null participants uids. */
  readonly participantUids: readonly string[];

  /** SHA-256 over the canonical terms. Embedded in the WebAuthn challenge. */
  readonly contentHash: string;
  /** Hash of the previous event, so tampering with history is visible. */
  readonly chainHead: string | null;

  /** Clock of the device that created it. Trust nothing here. */
  readonly declaredAt: number;
  /** Server clock at first sync. This is the defensible timestamp. */
  readonly certifiedAt: number | null;

  readonly createdBy: string;
  readonly updatedAt: number;
  /** Id of the consent record under users/{uid}/consents. Required before any capture. */
  readonly consentId: string | null;
  /** Id (SHA-256 of the token) of the invite currently usable. Null until invited. */
  readonly inviteHash: string | null;
}

export interface Stage {
  readonly id: string;
  readonly agreementId: string;
  readonly order: number;
  readonly title: string;
  readonly amount: Money;
  readonly status: StageStatus;
  readonly dueDate: string | null;
  /**
   * Payments in this product are simulated end to end. No money moves. The
   * interface says so on every screen that shows one.
   */
  readonly simulatedPaymentRef: string | null;
}

export interface AgreementEvent {
  readonly id: string;
  readonly agreementId: string;
  /** Monotonic per agreement. Gaps mean a lost write, which is worth surfacing. */
  readonly seq: number;
  readonly kind:
    | 'created'
    | 'consent_given'
    | 'recording_added'
    | 'terms_corrected'
    | 'signed'
    | 'invite_sent'
    | 'counterpart_confirmed'
    | 'counterpart_declined'
    | 'stage_delivered'
    | 'stage_paid'
    | 'disputed'
    | 'note_added'
    // [R] Kinds added so that every status change leaves an event. Agreement:
    | 'cancelled'
    | 'completed'
    | 'invite_expired'
    | 'review_started'
    | 'recording_restarted'
    | 'dispute_resolved'
    // [R] Stages. `stages_planned` and `stage_fix_requested` have no code path yet.
    | 'stages_planned'
    | 'stage_started'
    | 'stage_disputed'
    | 'stage_dispute_resolved'
    | 'stage_fix_requested';
  /** One readable line. This is what a third party reads in the timeline. */
  readonly summary: string;
  readonly actorUid: string | null;
  readonly declaredAt: number;
  readonly certifiedAt: number | null;
  readonly prevHash: string | null;
  readonly hash: string;
}

export interface Invite {
  readonly token: string;
  readonly agreementId: string;
  readonly expiresAt: number;
  readonly usedAt: number | null;
  readonly role: Role;
}