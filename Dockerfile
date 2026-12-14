FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends clang lld \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --chown=node:node . .

USER node

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=10000

EXPOSE 10000

CMD ["node", "src/server.mjs"]
