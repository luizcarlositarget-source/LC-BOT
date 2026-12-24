# Imagem única: compila o frontend e o backend, e o backend serve tudo na porta 3001
FROM node:22-alpine AS build
WORKDIR /app
COPY frontend/package*.json frontend/
RUN cd frontend && npm ci
COPY backend/package*.json backend/
RUN cd backend && npm ci
COPY frontend frontend
COPY backend backend
RUN cd frontend && npm run build && cd ../backend && npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/backend/node_modules backend/node_modules
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/backend/sql backend/sql
COPY --from=build /app/backend/empresas backend/empresas
COPY --from=build /app/backend/package.json backend/package.json
COPY --from=build /app/frontend/dist frontend/dist
WORKDIR /app/backend
EXPOSE 3001
CMD ["node", "dist/index.js"]
