import express, { type Application } from 'express';

import { connectDatabase } from './config/database';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import { notFoundHandler } from './middleware/not-found.middleware';
import { sanitizeRequest } from './middleware/sanitize';
import { apiRouter } from './routes';

/**
 * Builds the Express application: JSON body parsing, request sanitization,
 * every API router mounted under `/api/<version>`, then the 404 and error
 * middleware last. No route logic and
 * no `listen()` call, which belongs to `server.ts` so the app stays importable
 * by tests (AGENTS.md §3).
 */
export function createApp(): Application {
  const app: Application = express();

  app.disable('x-powered-by');
  // No operation takes more than a few hundred bytes of JSON. Form bodies are not parsed at
  // all: the contract has none, and `qs` would turn `a[$ne]=` into a nested operator object.
  app.use(express.json({ limit: '16kb' }));
  app.use(sanitizeRequest);

  app.use(`/api/${env.apiVersion}`, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

/**
 * Database connection shell: opens the Mongoose connection the services' models
 * use, from the typed configuration rather than a hard-coded string. `server.ts`
 * awaits it before listening and decides what a failure means per environment.
 */
export async function connectAppDatabase(): Promise<void> {
  await connectDatabase(env.mongodbUri);
}
