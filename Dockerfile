ARG NODE_BASE=node@sha256:fe4f6d74e20370acb04ad889077d14d0f64a9c8ea6a42bc60cddf1e844699914
FROM ${NODE_BASE} AS build
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY package*.json ./
RUN npm install -g npm@11.9.0
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM build AS qa
RUN apk upgrade --no-cache && apk add --no-cache ffmpeg font-dejavu

FROM build AS production-deps
RUN npm prune --omit=dev --no-audit --no-fund

FROM ${NODE_BASE} AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3070
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Public web manifest must remain readable by the unprivileged runtime user.
RUN test -f /app/dist/brand-site.webmanifest && chmod 0644 /app/dist/brand-site.webmanifest
COPY --from=build /app/package.json ./package.json
RUN apk upgrade --no-cache && apk add --no-cache ffmpeg font-dejavu && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v1.22.22 && \
    rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg && \
    test ! -d node_modules/vite && test ! -d node_modules/esbuild
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3070
CMD ["node", "dist/server.cjs"]
