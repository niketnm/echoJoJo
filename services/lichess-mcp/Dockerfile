FROM node:22-slim

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/host/package.json apps/host/package.json
COPY packages/core/package.json packages/core/package.json
COPY services/lichess-mcp/package.json services/lichess-mcp/package.json
COPY packages/database/package.json packages/database/package.json

RUN npm ci

COPY services/lichess-mcp services/lichess-mcp
COPY packages/core packages/core
COPY packages/database packages/database

WORKDIR /app/services/lichess-mcp

ENV NODE_ENV=production

EXPOSE 8001

CMD ["npm", "run", "dev"]
