# The ONNX runtime needs Debian's C library, so this isn't Alpine like the app's image.
FROM node:22-slim
WORKDIR /reader
COPY package.json package-lock.json ./
# Scripts are off: they would only fetch graphics card support, which the reader doesn't use.
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY *.mjs ./
RUN node models.mjs && rm -f *.test.mjs
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8090
USER node
EXPOSE 8090
HEALTHCHECK --start-period=30s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.mjs"]
