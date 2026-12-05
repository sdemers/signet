# Signet — Dockerfile
# Multi-stage build: compile the SvelteKit app, then run it on a slim image.
#
# Build:
#   docker build -t signet .
# Run (data persisted in a named volume):
#   docker run -d --name signet -p 3000:3000 \
#     -e ORIGIN=https://signet.yourdomain.com \
#     -v signet-data:/data signet

# ---------- Build stage ----------
FROM node:20-bookworm AS build
WORKDIR /app

# Native module build tools (better-sqlite3 compiles from source)
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    python3 \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---------- Run stage ----------
FROM node:20-slim
WORKDIR /app

RUN groupadd -r signet && useradd -r -g signet signet

COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./

# Configuration (override at runtime with -e or --env-file)
ENV DATA_DIR=/data
ENV PORT=3000
ENV ORIGIN=http://localhost:3000
ENV BODY_SIZE_LIMIT=6M
ENV NODE_ENV=production

EXPOSE 3000

# Persistent SQLite database
RUN mkdir -p /data && chown signet:signet /data
VOLUME /data

USER signet

CMD ["node", "build"]
