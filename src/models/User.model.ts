import { model, Schema, type Model } from 'mongoose';

import { ROLES, USER_ID_PATTERN, type Role } from '../types/reservation';

/**
 * Persisted shape of a user (student or staff). Its public fields map
 * one-to-one to `components/schemas/User` in docs/openapi.yaml, with `_id`
 * exposed as `id`. `tenantId` is the internal partition key, and `role` and
 * `passwordHash` back `POST /auth/login`; none of the three is ever serialized
 * (AGENTS.md §1). `passwordHash` is not even loaded unless a query selects it.
 */
export interface UserEntity {
  _id: string;
  tenantId: string;
  name: string;
  email: string;
  role: Role;
  /** `scrypt$<salt>$<hash>` from `src/utils/password.ts`; a user without one cannot log in. */
  passwordHash?: string;
}

const userSchema = new Schema<UserEntity>(
  {
    _id: { type: String, required: true, match: USER_ID_PATTERN },
    tenantId: { type: String, required: true, immutable: true },
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    role: { type: String, required: true, enum: ROLES, default: 'STUDENT' },
    passwordHash: { type: String, select: false },
  },
  // Reject unknown fields rather than drop them, like the contract's additionalProperties: false.
  { strict: 'throw', versionKey: false },
);

// An email identifies one account per campus, but the same address may exist on another tenant.
userSchema.index({ tenantId: 1, email: 1 }, { unique: true });

export const UserModel: Model<UserEntity> = model<UserEntity>('User', userSchema);
