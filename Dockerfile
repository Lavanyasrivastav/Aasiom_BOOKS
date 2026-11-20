FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY client ./client
ENV NODE_ENV=production PORT=3000
VOLUME /app/server/data
EXPOSE 3000
CMD ["npm", "start"]
