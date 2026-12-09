# syntax=docker/dockerfile:1
# Build nativo (BUILDPLATFORM); a imagem final só copia arquivos, então pode ser
# montada para arm64 (Graviton) sem emulação.

FROM --platform=$BUILDPLATFORM public.ecr.aws/docker/library/node:22-alpine AS build
WORKDIR /src
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Único módulo nativo (hash de senha): binário da arquitetura de destino
ARG TARGETARCH
RUN set -eu; \
    case "$TARGETARCH" in arm64) A=arm64 ;; amd64) A=x64 ;; *) echo "arquitetura $TARGETARCH" >&2; exit 1 ;; esac; \
    V=$(node -p "require('@node-rs/argon2/package.json').version"); \
    mkdir -p /tmp/argon && cd /tmp/argon && npm pack --silent "@node-rs/argon2-linux-$A-musl@$V" && tar xzf ./*.tgz; \
    rm -rf /src/.next/standalone/node_modules/@node-rs/argon2-linux-*; \
    mkdir -p "/src/.next/standalone/node_modules/@node-rs/argon2-linux-$A-musl"; \
    cp -r package/. "/src/.next/standalone/node_modules/@node-rs/argon2-linux-$A-musl/"

# Dados de demonstração (script avulso, empacotado com suas dependências)
RUN npx esbuild scripts/demo-data.ts --bundle --platform=node --format=esm --target=node22 \
      --outfile=/demo/demo-data.mjs --log-level=warning \
      --banner:js="import{createRequire}from'module';const require=createRequire(import.meta.url);"

# Dependências do script de migração (JavaScript puro)
RUN set -eu; mkdir /migrate && cd /migrate && echo '{"type":"module"}' > package.json && \
    npm install --silent --omit=dev --no-package-lock \
      "drizzle-orm@$(node -p "require('/src/node_modules/drizzle-orm/package.json').version")" \
      "pg@$(node -p "require('/src/node_modules/pg/package.json').version")"

FROM public.ecr.aws/docker/library/node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
COPY --from=build /src/.next/standalone ./
COPY --from=build /src/.next/static ./.next/static
COPY --from=build /src/public ./public
COPY --from=build /migrate ./migrate
COPY --from=build /demo ./demo
COPY drizzle ./drizzle
COPY scripts/migrate.mjs ./migrate/migrate.mjs
COPY deploy ./deploy
USER node
EXPOSE 3000
CMD ["sh", "-c", "node migrate/migrate.mjs && exec node server.js"]
