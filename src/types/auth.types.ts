import type { Role } from './reservation';

/** The verified claims of an access token: the `bearerAuth` scheme in docs/openapi.yaml. */
export interface AccessTokenClaims {
  /** The caller's user id. */
  readonly sub: string;
  /** The caller's campus tenant. */
  readonly tid: string;
  readonly role: Role;
  /** Issued-at and expiry, in seconds since the epoch. */
  readonly iat: number;
  readonly exp: number;
}

/** The identity a request carries once `authenticate` has accepted its bearer token. */
export interface AuthenticatedUser {
  readonly userId: string;
  readonly tenantId: string;
  readonly role: Role;
}

/** The part of the caller's identity that decides whose reservations they may act on. */
export type Requester = Pick<AuthenticatedUser, 'userId' | 'role'>;
