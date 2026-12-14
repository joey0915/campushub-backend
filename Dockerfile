# CampusHub production image: one Node process serves the API under /api/v1 and the
# built React client at /. Configure it through environment variables only (.env.example).

FROM node:22-alpine AS build
WORKDIR /app
# mongodb-memory-server is a test-only devDependency; skip its mongod download.
ENV MONGOMS_DISABLE_POSTINSTALL=1
COPY package.json package-lock.json ./
RUN npm ci
COPY client/package.json client/package-lock.json ./client/
RUN npm ci --prefix client
COPY tsconfig.json tsconfig.build.json ./
COPY shared ./shared
COPY src ./src
COPY client ./client
# Production APIs issue no development tokens, so the client is built for password sign-in.
RUN npm run build && VITE_AUTH_MODE=password npm --prefix client run build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    CLIENT_DIST_DIR=/app/client/dist
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/client/dist ./client/dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/v1/health" >/dev/null || exit 1
CMD ["node", "dist/src/server.js"]
