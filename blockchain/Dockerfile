FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npx hardhat compile
RUN chmod +x ./entrypoint.sh

EXPOSE 8545

CMD ["./entrypoint.sh"]