FROM node:24.22.1-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY server.mjs test.mjs ./
USER node
CMD ["node", "--max-old-space-size=7500", "server.mjs"]
