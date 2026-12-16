FROM node:22-slim

WORKDIR /app

COPY Backend/package*.json ./Backend/
RUN npm ci --prefix Backend --omit=dev

COPY Frontend/package*.json ./Frontend/
RUN npm ci --prefix Frontend

COPY Backend ./Backend
COPY Frontend ./Frontend

RUN npm run build --prefix Frontend

ENV NODE_ENV=production
ENV PORT=5000

EXPOSE 5000

CMD ["node", "Backend/server.js"]
