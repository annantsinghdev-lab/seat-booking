FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY db ./db
COPY src ./src
USER node
# Create the tables and sample data if needed, then start the API.
CMD ["sh", "-c", "node db/setup.js && exec node src/server.js"]
