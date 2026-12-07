FROM node:26.13.0-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /workspace

FROM base AS dependencies
RUN npm install --global pnpm@12.22.0
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/studio/package.json ./apps/studio/package.json
RUN pnpm install --no-frozen-lockfile

FROM dependencies AS build
COPY apps/studio ./apps/studio
RUN mkdir -p apps/studio/public
RUN pnpm --filter @vexorasuite/studio build

FROM base AS runtime
ENV NODE_ENV=production
ENV PORT=3002
ENV HOSTNAME=0.0.0.0
WORKDIR /workspace/apps/studio
COPY --from=build --chown=node:node /workspace/node_modules /workspace/node_modules
COPY --from=build --chown=node:node /workspace/apps/studio/node_modules ./node_modules
COPY --from=build --chown=node:node /workspace/apps/studio/.next ./.next
COPY --from=build --chown=node:node /workspace/apps/studio/public ./public
COPY --from=build --chown=node:node /workspace/apps/studio/package.json ./package.json
COPY --from=build --chown=node:node /workspace/apps/studio/next.config.js ./next.config.js
USER node
EXPOSE 3002
CMD ["node", "node_modules/next/dist/bin/next", "start", "--port", "3002", "--hostname", "0.0.0.0"]