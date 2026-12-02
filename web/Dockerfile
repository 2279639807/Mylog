# ---------- 构建 ----------
FROM node:24-alpine AS build
WORKDIR /app
ARG NPM_REGISTRY=https://registry.npmmirror.com
ENV NODE_OPTIONS=--max-old-space-size=768
COPY package*.json ./
RUN npm config set registry "$NPM_REGISTRY" \
 && (npm ci --no-audit --no-fund || npm install --no-audit --no-fund)
COPY . .
RUN npm run build

# ---------- 运行：Caddy 同时负责静态文件和 HTTPS ----------
FROM caddy:2.8-alpine
COPY --from=build /app/dist /srv
EXPOSE 80 443
