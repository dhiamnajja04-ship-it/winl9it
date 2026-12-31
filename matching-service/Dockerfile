# « slim » et non « alpine » : la bibliothèque d'IA (onnxruntime) a besoin de glibc
FROM node:22-slim
WORKDIR /app
# Pas de fichiers pour carte graphique NVIDIA : le modèle tourne sur le processeur
ENV ONNXRUNTIME_NODE_INSTALL=skip

# Dépendances d'abord : cette couche est réutilisée tant que package*.json ne change pas
COPY package*.json ./
# puis on retire les fichiers d'onnxruntime prévus pour Windows et macOS (plus de 200 Mo inutiles ici)
RUN npm ci --omit=dev \
 && rm -rf node_modules/onnxruntime-node/bin/napi-v*/win32 node_modules/onnxruntime-node/bin/napi-v*/darwin

COPY . .
ENV NODE_ENV=production
EXPOSE 3004

# node directement (et non npm start) : il reçoit le signal d'arrêt et se désenregistre de Consul
CMD ["node", "src/server.js"]
