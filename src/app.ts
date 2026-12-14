import express, { type Application } from 'express';

import { connectDatabase } from './config/database';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import { notFoundHandler } from './middleware/not-found.middleware';
import { sanitizeRequest } from './middleware/sanitize';
import { apiRouter } from './routes';

/**
 * Builds the Express application: JSON body parsing, request sanitization,
 * every API router mounted under `/api/<version>`, the built client when
 * `CLIENT_DIST_DIR` is set, then the 404 and error middleware last. No route logic and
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
  // A deployment can serve the built client from the same origin, so the browser needs no
  // CORS and the client keeps its relative `/api/v1` base path. Unknown paths still 404.
  if (env.clientDistDir !== null) {
    app.use(express.static(env.clientDistDir, { dotfiles: 'ignore', index: 'index.html' }));
  }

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
