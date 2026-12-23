FROM node:22-alpine

WORKDIR /app

RUN apk add --no-cache openssl

#evita di reinstallare i pacchetti a ogni rebuild
COPY package*.json ./
RUN npm ci

COPY . .
RUN npx prisma generate
RUN npm run build

EXPOSE 3000

CMD ["npm", "start"]