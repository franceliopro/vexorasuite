FROM node:26.13.0-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /workspace

FROM base AS dependencies
RUN npm install --global pnpm@12.22.0
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/traffic-manager/package.json ./apps/traffic-manager/package.json
RUN pnpm install --no-frozen-lockfile

FROM dependencies AS build
COPY apps/traffic-manager ./apps/traffic-manager
RUN mkdir -p apps/traffic-manager/public
RUN pnpm --filter @vexorasuite/traffic-manager build

FROM base AS runtime
ENV NODE_ENV=production
ENV PORT=3001
ENV HOSTNAME=0.0.0.0
WORKDIR /workspace/apps/traffic-manager
COPY --from=build --chown=node:node /workspace/node_modules /workspace/node_modules
COPY --from=build --chown=node:node /workspace/apps/traffic-manager/node_modules ./node_modules
COPY --from=build --chown=node:node /workspace/apps/traffic-manager/.next ./.next
COPY --from=build --chown=node:node /workspace/apps/traffic-manager/public ./public
COPY --from=build --chown=node:node /workspace/apps/traffic-manager/package.json ./package.json
COPY --from=build --chown=node:node /workspace/apps/traffic-manager/next.config.js ./next.config.js
COPY --from=build --chown=node:node /workspace/apps/traffic-manager/prisma ./prisma
USER node
EXPOSE 3001
CMD ["node", "node_modules/next/dist/bin/next", "start", "--port", "3001", "--hostname", "0.0.0.0"]