FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends stockfish \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/host/package.json apps/host/package.json
COPY services/lichess-mcp/package.json services/lichess-mcp/package.json
COPY services/stockfish/package.json services/stockfish/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/database/package.json packages/database/package.json

RUN npm ci

COPY services/stockfish services/stockfish
COPY packages/core packages/core

WORKDIR /app/services/stockfish

ENV NODE_ENV=production
ENV PORT=8002

EXPOSE 8002

CMD ["npm", "run", "dev"]
