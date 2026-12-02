FROM node:22-bookworm-slim AS build
WORKDIR /src/services/three-four-go
COPY services/three-four-go/package*.json ./
RUN npm ci --no-audit --no-fund
COPY services/three-four-go/src ./src
COPY apps/three-four-go/game/net/protocol.ts apps/three-four-go/game/net/tracks.ts /src/apps/three-four-go/game/net/
COPY apps/three-four-go/game/data/tracks /src/apps/three-four-go/game/data/tracks
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /srv/three-four-go
COPY services/three-four-go/package*.json services/three-four-go/wrangler.json ./
RUN apt-get update -qq \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && npm ci --omit=dev --no-audit --no-fund \
    && install -d -o node -g node -m 0700 /var/lib/three-four-go
COPY --from=build /src/services/three-four-go/dist ./dist
USER node
EXPOSE 8787
CMD ["./node_modules/.bin/workerd", "serve", "wrangler.json", "--socket-addr", "http=0.0.0.0:8787", "--data-dir", "/var/lib/three-four-go"]
