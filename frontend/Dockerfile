# syntax=docker/dockerfile:1

FROM node:22-alpine AS build

WORKDIR /src

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Vite inlines import.meta.env at build time, so the endpoint's location is fixed
# here rather than at run time. It is relative on purpose: nginx proxies /api to the
# service, so one image works behind any host without being rebuilt for it.
ENV VITE_API_BASE_URL=/api/v1
RUN npm run build

# Unprivileged rather than the stock image: this one listens on 8080 as a non-root
# user, which is the standing the backend's scratch image is held to.
FROM nginxinc/nginx-unprivileged:1.29-alpine

COPY --from=build /src/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080
