# syntax=docker/dockerfile:1
# Project Management API — zero runtime dependencies, so the image is just
# Node plus the source tree. Multi-stage keeps the final image minimal
# and runs as a non-root user.

FROM node:22-alpine AS base
WORKDIR /app
ENV NODE_ENV=production

# ---- dependencies (none at runtime; typescript is a devDependency only,
# ---- so this stage exists for future-proofing and layer caching)
FROM base AS deps
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund \
 && npm cache clean --force

# ---- runtime
FROM base AS runtime
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY openapi.yaml ./openapi.yaml

# Drop root: the stock node image ships an unprivileged `node` user.
USER node

ENV HOST=0.0.0.0 \
    PORT=3000
EXPOSE 3000

# Liveness probe against the API's own /health endpoint (no curl needed).
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/server.js"]
