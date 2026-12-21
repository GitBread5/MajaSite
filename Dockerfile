FROM node:22-alpine

WORKDIR /app

COPY package.json server.mjs storage.mjs ./
COPY public ./public

ENV NODE_ENV=production
ENV PORT=8080
ENV HOST=0.0.0.0

USER node

EXPOSE 8080

CMD ["node", "server.mjs"]
