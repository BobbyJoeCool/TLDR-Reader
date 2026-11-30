# TLDR Reader: one image for the web app/API and the ingest jobs.
# GitHub Actions builds and publishes it on every push to main
# (.github/workflows/docker-image.yml). To build by hand on an Apple Silicon Mac:
#   docker buildx build --platform linux/amd64 -t ghcr.io/bobbyjoecool/tldr-reader:latest --load .

# ── Build stage: compile the React app ─────────────────────────────
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY src ./src
COPY public ./public
RUN npx vite build

# ── Runtime stage ─────────────────────────────────────────────────
FROM node:24-alpine
ENV NODE_ENV=production \
    PORT=3000 \
    ARCHIVE_DIR=/data/archive \
    DIST_DIR=/app/dist \
    NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server ./server
COPY scripts ./scripts
# Files keep their host permissions through COPY; make sure the unprivileged
# user can read everything (it doesn't need to write anything in /app).
RUN chmod -R a+rX /app

# The built-in `node` user (uid 1000). The archive folder mounted at
# /data/archive must be writable by uid 1000 for the ingest jobs.
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node_modules/.bin/tsx", "server/index.ts"]
