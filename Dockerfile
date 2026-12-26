ARG BASE=node:24-alpine@sha256:da569d43a16b0fb87cfd57abdbf55e8bf7175a19683ebca4328bbddb68061a4c
FROM --platform=$BUILDPLATFORM ${BASE} AS build
WORKDIR /app
COPY package*.json ./
COPY vendor ./vendor
RUN npm ci --offline --omit=dev --ignore-scripts && rm -rf vendor && mkdir /data && chmod 700 /data
COPY anki.js core.js language.js login.js password.js providers.js recordings.js server.js compose.yaml LICENSE ./
COPY data ./data
COPY public ./public
RUN chmod -R a+rX /app

FROM ${BASE}
ARG VCS_REF=local
LABEL org.opencontainers.image.title="LuluDu" org.opencontainers.image.revision=$VCS_REF org.opencontainers.image.source="https://github.com/notexploiting/luludu"
WORKDIR /app
COPY --from=build /app /app
COPY --from=build --chown=node:node /data /data
USER node
ENV DATA_DIR=/data HOST=0.0.0.0 PORT=3000
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=15s --start-period=5s CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server.js"]
