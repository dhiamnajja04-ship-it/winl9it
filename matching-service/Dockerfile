FROM node:22-alpine
WORKDIR /app

# Dépendances d'abord : cette couche est réutilisée tant que package*.json ne change pas
COPY package*.json ./
RUN npm ci --omit=dev

COPY . .
ENV NODE_ENV=production
EXPOSE 3004

# node directement (et non npm start) : il reçoit le signal d'arrêt et se désenregistre de Consul
CMD ["node", "src/server.js"]
