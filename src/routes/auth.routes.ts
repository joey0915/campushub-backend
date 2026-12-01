import { Router } from 'express';

import { authController } from '../controllers/auth.controller';

/** Route wiring for the Auth operations in docs/openapi.yaml (AGENTS.md §3). */
const authRouter: Router = Router();

authRouter.post('/auth/dev-token', authController.issueDevToken);

export { authRouter };
