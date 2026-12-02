# ---------- 依赖（没有原生模块，不需要编译工具链） ----------
FROM node:24-alpine AS deps
WORKDIR /app
ARG NPM_REGISTRY=https://registry.npmmirror.com
COPY package*.json ./
RUN npm config set registry "$NPM_REGISTRY" \
 && (npm ci --omit=dev --no-audit --no-fund || npm install --omit=dev --no-audit --no-fund)

# ---------- 编译 TypeScript ----------
FROM node:24-alpine AS build
WORKDIR /app
ARG NPM_REGISTRY=https://registry.npmmirror.com
COPY package*.json ./
RUN npm config set registry "$NPM_REGISTRY" \
 && (npm ci --no-audit --no-fund || npm install --no-audit --no-fund)
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---------- 运行 ----------
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# node:sqlite 在 Node 24 里已经稳定，只是还会打一条 ExperimentalWarning
RUN mkdir -p /data && chown -R node:node /data /app
USER node
EXPOSE 8080
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/index.js"]
