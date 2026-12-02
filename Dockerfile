FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY web ./web
ENV PORT=8077
EXPOSE 8077
CMD ["node", "src/server.ts"]
