import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { env } from '../config/env';
import type { AuthenticatedUser } from '../types/auth.types';
import type { Role } from '../types/reservation';
import { ForbiddenError, UnauthorizedError } from '../utils/app-error';
import { verifyAccessToken } from '../utils/jwt';

/**
 * Authentication and authorization for the reservation routes (Lab 10).
 *
 * `authenticate` turns a bearer token into the caller's identity, and the checks
 * below compare that identity, never a client-sent `userId` or `tenantId`, with
 * what the request asks for. Ownership of an existing reservation is only known
 * in the database, so cancellation passes the caller to the service, which
 * matches the owner inside the same atomic update that cancels.
 */

const BEARER_HEADER = /^Bearer ([A-Za-z0-9._-]+)$/;

// Keyed by the request object, so the identity cannot be forged through req.body or headers.
const authenticatedUsers = new WeakMap<Request, AuthenticatedUser>();

function missingCredentials(): UnauthorizedError {
  return new UnauthorizedError('A valid bearer token is required.');
}

/** Accepts the request only with a valid `Authorization: Bearer <JWT>` header (401 otherwise). */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const token = BEARER_HEADER.exec(req.headers.authorization ?? '')?.[1];
  if (token === undefined) {
    next(missingCredentials());
    return;
  }
  let user: AuthenticatedUser;
  try {
    const claims = verifyAccessToken(token, env.jwtSecret);
    user = { userId: claims.sub, tenantId: claims.tid, role: claims.role };
  } catch (error: unknown) {
    next(error);
    return;
  }
  authenticatedUsers.set(req, user);
  next();
}

/** The caller `authenticate` identified; a route that forgot `authenticate` fails closed with 401. */
export function getAuthenticatedUser(req: Request): AuthenticatedUser {
  const user = authenticatedUsers.get(req);
  if (user === undefined) {
    throw missingCredentials();
  }
  return user;
}

/** Lets the request through only when the authenticated caller has `role` (403 otherwise). */
export function requireRole(role: Role): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const user = authenticatedUsers.get(req);
    if (user === undefined) {
      next(missingCredentials());
      return;
    }
    next(
      user.role === role
        ? undefined
        : new ForbiddenError(`This operation requires the ${role} role.`),
    );
  };
}

/** Throws 403 unless `user` may act for `userId`: they are that user, or STAFF on the campus. */
export function assertCanActForUser(user: AuthenticatedUser, userId: string): void {
  if (user.role !== 'STAFF' && user.userId !== userId) {
    throw new ForbiddenError();
  }
}
