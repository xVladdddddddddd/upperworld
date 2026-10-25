# One container runs everything: the game server, which also serves the built
# client. Works on any host that runs Docker images (a VPS, Railway, Fly.io...).
FROM node:22-slim

WORKDIR /app

# Install dependencies first, so Docker can cache this layer between builds.
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080
CMD ["npm", "start"]
