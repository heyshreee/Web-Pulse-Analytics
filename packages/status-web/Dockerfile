FROM docker.io/library/node:24-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
ENV NODE_ENV=production PORT=5180 HOST=0.0.0.0
USER node
EXPOSE 5180
CMD ["node","src/server.js"]
