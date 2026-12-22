FROM node:22-alpine
WORKDIR /app

# Dépendances d'abord : cette couche est réutilisée tant que package*.json ne change pas
COPY package*.json ./
RUN npm ci --omit=dev

COPY . .
ENV NODE_ENV=production
EXPOSE 3000

# node directement (et non npm start) : il reçoit le signal d'arrêt
CMD ["node", "src/server.js"]
