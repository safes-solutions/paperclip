FROM node:24-alpine

WORKDIR /app
COPY --chown=node:node server.mjs /app/server.mjs
USER node

EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=4s --start-period=30s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+Number(process.env.PORT||8787)+'/health',{redirect:'error',signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "/app/server.mjs"]
