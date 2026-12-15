# syntax=docker/dockerfile:1
# Version figée (plus de `canary` qui change tous les jours) et dépendances de
# production uniquement.
FROM oven/bun:1.4.5-alpine
# Correctifs de sécurité de l'image de base
RUN apk upgrade --no-cache
WORKDIR /app
ENV NODE_ENV=production
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY . .
USER bun
EXPOSE 3001
CMD ["bun", "run", "start"]
