FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN mkdir -p data && chown node data
USER node
ENV PORT=3000 DB_PATH=/app/data/qer3a.sqlite
EXPOSE 3000
CMD ["node", "server/index.js"]
