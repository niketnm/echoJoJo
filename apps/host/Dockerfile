FROM node:22-slim

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/host/package.json apps/host/package.json
COPY packages/core/package.json packages/core/package.json
COPY services/lichess-mcp/package.json services/lichess-mcp/package.json
COPY packages/database/package.json packages/database/package.json

RUN npm ci

COPY apps/host apps/host
COPY packages/core packages/core
COPY packages/database packages/database

WORKDIR /app/apps/host

ENV NODE_ENV=production
ENV PORT=4173

EXPOSE 4173

CMD ["npm", "run", "start"]
