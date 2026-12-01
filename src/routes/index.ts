import { Router } from 'express';

import { authRouter } from './auth.routes';
import { healthRouter } from './health.routes';
import { reservationRouter } from './reservation.routes';

/** Aggregates every feature router mounted under `/api/<version>`. */
const apiRouter: Router = Router();

apiRouter.use(healthRouter);
apiRouter.use(authRouter);
apiRouter.use(reservationRouter);

export { apiRouter };
