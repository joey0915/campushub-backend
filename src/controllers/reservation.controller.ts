import type { Request, Response } from 'express';

import { assertCanActForUser, getAuthenticatedUser } from '../middleware/auth';
import { reservationService } from '../services/reservation.service';
import {
  OBJECT_ID_PATTERN,
  USER_ID_PATTERN,
  type CreateReservationRequest,
  type CreateReservationResponses,
  type ListUserReservationsParams,
  type ListUserReservationsResponses,
  type ReservationIdParams,
  type ReservationTransitionResponses,
} from '../types/reservation';
import { ValidationError } from '../utils/app-error';
import { isIsoDateTime, isRecord } from '../utils/validation';

// `Reservation` in its request role: server-assigned fields are read-only.
const WRITABLE_FIELDS: ReadonlySet<string> = new Set([
  'resourceId',
  'userId',
  'startTime',
  'endTime',
]);
const READ_ONLY_FIELDS: ReadonlySet<string> = new Set(['id', 'status']);

/** One string format a field must match, and how a 400 message describes it. */
interface FieldFormat {
  readonly isValid: (value: string) => boolean;
  readonly description: string;
}

const USER_ID: FieldFormat = {
  isValid: (value) => USER_ID_PATTERN.test(value),
  description: '1-64 letters, digits, hyphens or underscores',
};
const OBJECT_ID: FieldFormat = {
  isValid: (value) => OBJECT_ID_PATTERN.test(value),
  description: 'a 24-character hexadecimal ObjectId',
};
const DATE_TIME: FieldFormat = {
  isValid: isIsoDateTime,
  description: 'an ISO 8601 date-time with a UTC offset, e.g. 2026-10-01T10:00:00Z',
};

function readField(source: Record<string, unknown>, field: string, format: FieldFormat): string {
  const value = source[field];
  if (value === undefined) {
    throw new ValidationError(`${field} is required.`);
  }
  if (typeof value !== 'string' || !format.isValid(value)) {
    throw new ValidationError(`${field} must be ${format.description}.`);
  }
  return value;
}

function parseCreateReservationRequest(body: unknown): CreateReservationRequest {
  if (!isRecord(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  for (const field of Object.keys(body)) {
    if (READ_ONLY_FIELDS.has(field)) {
      throw new ValidationError(`${field} is read-only and must not be sent.`);
    }
    if (!WRITABLE_FIELDS.has(field)) {
      throw new ValidationError(`Unknown property: ${field}.`);
    }
  }

  const request: CreateReservationRequest = {
    resourceId: readField(body, 'resourceId', OBJECT_ID),
    userId: readField(body, 'userId', USER_ID),
    startTime: readField(body, 'startTime', DATE_TIME),
    endTime: readField(body, 'endTime', DATE_TIME),
  };
  if (Date.parse(request.endTime) <= Date.parse(request.startTime)) {
    throw new ValidationError('endTime must be later than startTime.');
  }
  return request;
}

function parseListUserReservationsParams(params: Request['params']): ListUserReservationsParams {
  return { userId: readField(params, 'userId', USER_ID) };
}

function parseReservationIdParams(params: Request['params']): ReservationIdParams {
  return { id: readField(params, 'id', OBJECT_ID) };
}

/**
 * HTTP boundary for the reservation operations in docs/openapi.yaml: every
 * input is narrowed to its contract type here (400 on failure), the caller is
 * authorized for the `userId` it names (403), then exactly one service call; the
 * service's 400/403/404/409 errors reach the central middleware through
 * asyncHandler. The tenant and the caller come from the verified bearer token,
 * never from a client-sent value (AGENTS.md §4).
 */
export const reservationController = {
  createReservation: async (
    req: Request,
    res: Response<CreateReservationResponses[201]>,
  ): Promise<void> => {
    const user = getAuthenticatedUser(req);
    const request = parseCreateReservationRequest(req.body);
    assertCanActForUser(user, request.userId);
    const reservation = await reservationService.createReservation(user.tenantId, request);

    res.status(201).json(reservation);
  },

  listUserReservations: async (
    req: Request,
    res: Response<ListUserReservationsResponses[200]>,
  ): Promise<void> => {
    const user = getAuthenticatedUser(req);
    const { userId } = parseListUserReservationsParams(req.params);
    assertCanActForUser(user, userId);
    const reservations = await reservationService.listReservationsForUser(user.tenantId, userId);

    res.status(200).json(reservations);
  },

  confirmReservation: async (
    req: Request,
    res: Response<ReservationTransitionResponses[200]>,
  ): Promise<void> => {
    const user = getAuthenticatedUser(req);
    const { id } = parseReservationIdParams(req.params);
    const reservation = await reservationService.confirmReservation(user.tenantId, id);

    res.status(200).json(reservation);
  },

  cancelReservation: async (
    req: Request,
    res: Response<ReservationTransitionResponses[200]>,
  ): Promise<void> => {
    const user = getAuthenticatedUser(req);
    const { id } = parseReservationIdParams(req.params);
    const reservation = await reservationService.cancelReservation(user.tenantId, id, user);

    res.status(200).json(reservation);
  },
} as const;
