import { Router } from 'express';

import { reservationController } from '../controllers/reservation.controller';
import { resourceController } from '../controllers/resource.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler } from '../utils/async-handler';

/**
 * Route wiring for the CampusHub Reservation API contract (docs/openapi.yaml):
 * one line per contract operation, delegating to its controller (AGENTS.md §3).
 * Paths are relative to the `/api/v1` mount point, the contract's server URL.
 * `authenticate` guards each reservation operation by name rather than by path
 * prefix, so an unmatched path still answers 404 instead of 401.
 */
const reservationRouter: Router = Router();

reservationRouter.get('/resources', asyncHandler(resourceController.listResources));
reservationRouter.post(
  '/reservations',
  authenticate,
  asyncHandler(reservationController.createReservation),
);
reservationRouter.get(
  '/reservations/user/:userId',
  authenticate,
  asyncHandler(reservationController.listUserReservations),
);
reservationRouter.patch(
  '/reservations/:id/confirm',
  authenticate,
  requireRole('STAFF'),
  asyncHandler(reservationController.confirmReservation),
);
reservationRouter.patch(
  '/reservations/:id/cancel',
  authenticate,
  asyncHandler(reservationController.cancelReservation),
);

export { reservationRouter };
