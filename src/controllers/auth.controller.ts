import type { Request, Response } from 'express';

import { env } from '../config/env';
import { authService } from '../services/auth.service';
import {
  isRole,
  PASSWORD_MAX_LENGTH,
  USER_ID_PATTERN,
  type DevTokenRequest,
  type IssueDevTokenResponses,
  type LoginRequest,
  type LogInResponses,
} from '../types/reservation';
import { NotFoundError, ValidationError } from '../utils/app-error';
import { isRecord } from '../utils/validation';

const DEV_TOKEN_FIELDS: ReadonlySet<string> = new Set(['userId', 'role']);
const LOGIN_FIELDS: ReadonlySet<string> = new Set(['userId', 'password']);

function parseLoginRequest(body: unknown): LoginRequest {
  if (!isRecord(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  const unknownField = Object.keys(body).find((field) => !LOGIN_FIELDS.has(field));
  if (unknownField !== undefined) {
    throw new ValidationError(`Unknown property: ${unknownField}.`);
  }
  const { userId, password } = body;
  if (typeof userId !== 'string' || !USER_ID_PATTERN.test(userId)) {
    throw new ValidationError('userId must be 1-64 letters, digits, hyphens or underscores.');
  }
  if (typeof password !== 'string' || password === '' || password.length > PASSWORD_MAX_LENGTH) {
    throw new ValidationError(
      `password must be a string of 1-${String(PASSWORD_MAX_LENGTH)} characters.`,
    );
  }
  return { userId, password };
}

function parseDevTokenRequest(body: unknown): DevTokenRequest {
  if (!isRecord(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  const unknownField = Object.keys(body).find((field) => !DEV_TOKEN_FIELDS.has(field));
  if (unknownField !== undefined) {
    throw new ValidationError(`Unknown property: ${unknownField}.`);
  }
  const { userId, role } = body;
  if (typeof userId !== 'string' || !USER_ID_PATTERN.test(userId)) {
    throw new ValidationError('userId must be 1-64 letters, digits, hyphens or underscores.');
  }
  if (role !== undefined && !isRole(role)) {
    throw new ValidationError('role must be STUDENT or STAFF when provided.');
  }
  return role === undefined ? { userId } : { userId, role };
}

/**
 * HTTP boundary for the Auth operations. Tokens are marked uncacheable. Both run on
 * the public campus, the deployment's configured tenant, as the catalogue does
 * (AGENTS.md §4).
 */
export const authController = {
  /** `POST /auth/login`, registered through asyncHandler. */
  logIn: async (req: Request, res: Response<LogInResponses[200]>): Promise<void> => {
    const credentials = parseLoginRequest(req.body);
    const token = await authService.logIn(env.defaultTenantId, credentials);

    res.status(200).set('Cache-Control', 'no-store').json(token);
  },

  /**
   * `POST /auth/dev-token`. Disabled deployments answer 404, as if the operation did not
   * exist. Synchronous, so Express 5 forwards a thrown error itself.
   */
  issueDevToken: (req: Request, res: Response<IssueDevTokenResponses[200]>): void => {
    if (!env.authDevLogin) {
      throw new NotFoundError('Development tokens are disabled on this deployment.');
    }
    const request = parseDevTokenRequest(req.body);
    const token = authService.issueDevToken(env.defaultTenantId, request);

    res.status(200).set('Cache-Control', 'no-store').json(token);
  },
} as const;
