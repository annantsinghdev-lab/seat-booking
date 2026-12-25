# One image with the website and the API, for hosts such as Render.
# Docker Compose does not use this file. It builds backend/ and frontend/ separately.

# Step 1: build the React app
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Step 2: the API, which also serves the built files
FROM node:22-alpine
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev
COPY backend/db ./db
COPY backend/src ./src
COPY --from=web /web/dist ./web
ENV NODE_ENV=production WEB_DIR=/app/web
USER node
# Create the tables and sample data if needed, then start the server.
CMD ["sh", "-c", "node db/setup.js && exec node src/server.js"]
