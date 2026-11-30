FROM node:22-alpine

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@latest --activate

# Copy root and app files
COPY package.json pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps ./apps
COPY data ./data

RUN pnpm install

EXPOSE 4000

ENV PORT=4000
ENV NODE_ENV=production

CMD ["node", "apps/server/src/index.js"]

