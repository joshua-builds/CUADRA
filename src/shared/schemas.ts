/**
 * Runtime validation.
 *
 * Owner: [R]. Anything crossing a boundary is parsed here: user input, model
 * output, and documents read back from Firestore. TypeScript types do not
 * survive the network, so the boundary needs a runtime check.
 */
import { z } from 'zod';

export const currencySchema = z.enum(['PEN', 'USD']);

export const moneySchema = z.object({
  // Integer céntimos. The ceiling is a sanity bound, not a business limit.
  minorUnits: z.number().int().min(0).max(100_000_000_00),
  currency: currencySchema,
});

export const roleSchema = z.enum(['provider', 'client']);

export const proofLevelSchema = z.enum(['confirmed', 'signed', 'reinforced', 'verified']);

export const agreementStatusSchema = z.enum([
  'draft',
  'consented',
  'recorded',
  'in_review',
  'signed',
  'invited',
  'active',
  'declined',
  'expired',
  'completed',
  'disputed',
  'cancelled',
]);

export const stageStatusSchema = z.enum([
  'pending',
  'in_progress',
  'delivered',
  'paid',
  'disputed',
]);

/** ISO date, no time. Deadlines in this product are days, not instants. */
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const draftTermsSchema = z.object({
  // Lower bound of 3: a one-letter description is not a record of anything.
  what: z.string().trim().min(3).max(500),
  amount: moneySchema.nullable(),
  deadline: isoDateSchema.nullable(),
  includes: z.array(z.string().trim().min(1).max(200)).max(20),
  excludes: z.array(z.string().trim().min(1).max(200)).max(20),
  place: z.string().trim().max(200).nullable(),
});

/** What must be present before the creator is allowed to sign. */
export const signableTermsSchema = draftTermsSchema.extend({
  amount: moneySchema,
  deadline: isoDateSchema,
});

export const participantSchema = z.object({
  uid: z.string().min(1).nullable(),
  role: roleSchema,
  displayName: z.string().trim().min(1).max(120),
  phoneHash: z.string().length(64).nullable(),
  proofLevel: proofLevelSchema,
  confirmedAt: z.number().int().positive().nullable(),
});

export const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/, 'Expected a lowercase SHA-256 hex');

export const agreementSchema = z.object({
  id: z.string().min(1),
  status: agreementStatusSchema,
  terms: draftTermsSchema,
  participants: z.object({ provider: participantSchema, client: participantSchema }),
  participantUids: z.array(z.string().min(1)).max(2),
  contentHash: sha256Schema,
  chainHead: sha256Schema.nullable(),
  declaredAt: z.number().int().positive(),
  certifiedAt: z.number().int().positive().nullable(),
  createdBy: z.string().min(1),
  updatedAt: z.number().int().positive(),
  consentId: z.string().min(1).max(128).nullable(),
  inviteHash: sha256Schema.nullable(),
});

export const stageSchema = z.object({
  id: z.string().min(1),
  agreementId: z.string().min(1),
  order: z.number().int().min(0).max(50),
  title: z.string().trim().min(1).max(200),
  amount: moneySchema,
  status: stageStatusSchema,
  dueDate: isoDateSchema.nullable(),
  simulatedPaymentRef: z.string().max(120).nullable(),
});

export const inviteSchema = z.object({
  // 128 bits of entropy, base64url. Guessing a link must not be feasible.
  token: z.string().regex(/^[A-Za-z0-9_-]{22,}$/),
  agreementId: z.string().min(1),
  expiresAt: z.number().int().positive(),
  usedAt: z.number().int().positive().nullable(),
  role: roleSchema,
});

export type MoneyInput = z.infer<typeof moneySchema>;
export type DraftTermsInput = z.infer<typeof draftTermsSchema>;
export type AgreementDoc = z.infer<typeof agreementSchema>;
export type StageDoc = z.infer<typeof stageSchema>;
export type InviteDoc = z.infer<typeof inviteSchema>;