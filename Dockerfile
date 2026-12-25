FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

# Dependencies first, so a code change does not reinstall them.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src

USER node
EXPOSE 5000
# Migrations are safe to run on every start: one transaction, an advisory lock, each file once.
# `exec` makes node the main process, so it receives SIGTERM and shuts down cleanly.
CMD ["sh", "-c", "node src/db/migrate.js && exec node src/index.js"]
