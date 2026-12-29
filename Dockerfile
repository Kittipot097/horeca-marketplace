# One file for every image:  docker build --target service --build-arg SERVICE=catalog .
#                            docker build --target web .
FROM node:24-alpine AS build
RUN npm install --global pnpm@12.26.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .
RUN pnpm install --offline --frozen-lockfile

FROM build AS web-build
RUN pnpm --filter "@horeca/web..." run build

FROM nginxinc/nginx-unprivileged:stable-alpine AS web
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web-build /repo/apps/web/dist /usr/share/nginx/html

# Last on purpose: Render builds the last stage and passes SERVICE from the service's settings.
FROM build AS service-build
ARG SERVICE
RUN pnpm --filter "@horeca/${SERVICE}..." run build \
 && pnpm --filter "@horeca/${SERVICE}" deploy --prod --legacy /out

FROM node:24-alpine AS service
ENV NODE_ENV=production
WORKDIR /app
COPY --from=service-build /out ./
USER node
CMD ["node", "dist/main.js"]
