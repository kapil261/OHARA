# Backend API for local Docker (Express 5 + Prisma).
# Keeps dev dependencies so `npm run db:seed` works inside the container.
FROM node:22-slim
WORKDIR /app
# Prisma needs OpenSSL on the slim image.
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig*.json vitest.config.ts ./
COPY src ./src
COPY scripts ./scripts
RUN npm run build

EXPOSE 4000
# Apply migrations, then start the API.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
