import type { NextFunction, Request, Response } from 'express';

import { ValidationError } from '../utils/app-error';
import { isRecord } from '../utils/validation';

/**
 * Rejects, before any controller runs, the two input shapes behind NoSQL
 * injection and HTTP parameter pollution (Lab 10, OWASP A03):
 *
 * - a JSON body key that MongoDB or JavaScript treats as syntax: a `$` operator
 *   such as `{"userId": {"$ne": null}}`, a dotted path, or a prototype key;
 * - a repeated query parameter, which Express parses into an array.
 *
 * Rejecting instead of stripping keeps the request the client sent and the
 * request the server acts on the same, so nothing is silently rewritten.
 * Controllers still validate every field; this is the layer underneath.
 */

const PROTOTYPE_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
// No contract body nests more than one level; anything this deep is hostile.
const MAX_DEPTH = 8;
const MAX_REPORTED_KEY_LENGTH = 40;

function isForbiddenKey(key: string): boolean {
  return key.startsWith('$') || key.includes('.') || PROTOTYPE_KEYS.has(key);
}

function describeKey(key: string): string {
  return key.length > MAX_REPORTED_KEY_LENGTH ? `${key.slice(0, MAX_REPORTED_KEY_LENGTH)}…` : key;
}

/** The first forbidden key anywhere in `value`, or undefined when it is clean. */
function findForbiddenKey(value: unknown, depth: number): string | undefined {
  if (depth > MAX_DEPTH) {
    throw new ValidationError('Request body is nested too deeply.');
  }
  const children: readonly unknown[] = Array.isArray(value)
    ? value
    : isRecord(value)
      ? Object.values(value)
      : [];
  if (isRecord(value)) {
    const forbidden = Object.keys(value).find(isForbiddenKey);
    if (forbidden !== undefined) {
      return forbidden;
    }
  }
  for (const child of children) {
    const forbidden = findForbiddenKey(child, depth + 1);
    if (forbidden !== undefined) {
      return forbidden;
    }
  }
  return undefined;
}

function assertCleanQuery(query: Request['query']): void {
  for (const [key, value] of Object.entries(query)) {
    if (isForbiddenKey(key)) {
      throw new ValidationError(`Query parameter ${describeKey(key)} is not allowed.`);
    }
    if (typeof value !== 'string') {
      throw new ValidationError(`Query parameter ${describeKey(key)} must be given once.`);
    }
  }
}

/** Registered after body parsing and before the routers in `app.ts`. */
export function sanitizeRequest(req: Request, _res: Response, next: NextFunction): void {
  try {
    assertCleanQuery(req.query);
    const forbidden = findForbiddenKey(req.body, 0);
    if (forbidden !== undefined) {
      throw new ValidationError(`Request body key ${describeKey(forbidden)} is not allowed.`);
    }
  } catch (error: unknown) {
    next(error);
    return;
  }
  next();
}
