# The API server as a container, for `docker compose --profile two` and for Azure. Render does not
# use this: it builds with the commands in render.yaml.
FROM node:24-slim
WORKDIR /app
COPY . .
RUN npx --yes pnpm@12.30.1 install --frozen-lockfile --filter server... \
  && rm -rf ~/.npm ~/.cache ~/.local
WORKDIR /app/apps/server
RUN npm run build
ARG GIT_COMMIT=dev
ENV GIT_COMMIT=$GIT_COMMIT
USER node
HEALTHCHECK --start-period=20s --start-interval=1s \
  CMD node -e "fetch('http://localhost:8080/api/health').catch(() => process.exit(1))"
CMD ["node", "dist/index.js"]
