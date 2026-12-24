# The ONNX runtime needs Debian's C library, so this isn't Alpine like the app's image.
FROM node:22-slim
WORKDIR /reader
COPY package.json package-lock.json ./
# Scripts are off: they would only fetch graphics card support, which the reader doesn't use.
# The runtime comes with files for every system; only this one's are kept.
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force \
  && cd node_modules/onnxruntime-node/bin/napi-v* \
  && find . -mindepth 2 -maxdepth 2 -type d ! -path "./linux/$(node -p process.arch)" -exec rm -rf {} +
# The models are part of the image, so a running reader never needs the internet.
COPY models.mjs ./
RUN node models.mjs
COPY *.mjs ./
RUN rm -f *.test.mjs
COPY licenses ./licenses
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8090 ORT_DISABLE_TELEMETRY=1
USER node
EXPOSE 8090
HEALTHCHECK --start-period=30s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.mjs"]
