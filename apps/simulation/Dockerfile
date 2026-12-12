# Build from the repo root: docker build -f apps/simulation/Dockerfile .
FROM node:22-slim
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --filter @aq/simulation...
ENV PORT=8080
EXPOSE 8080
CMD ["pnpm", "--filter", "@aq/simulation", "start"]
