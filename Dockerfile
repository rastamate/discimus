FROM node:26-slim AS builder
WORKDIR /app
ENV ONNXRUNTIME_NODE_INSTALL_CUDA=skip
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Sprachmodelle fest einbauen, kein Download zur Laufzeit: Kokoro (Englisch, quantisiert ~90 MB) und Piper mit deutschen Stimmen
FROM debian:bookworm-slim AS tts
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /opt
RUN curl -fsSL https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz | tar xz
RUN mkdir -p voices && cd voices \
 && for v in de/de_DE/thorsten/medium de/de_DE/kerstin/low fr/fr_FR/siwis/medium it/it_IT/paola/medium it/it_IT/riccardo/x_low; do \
      q=${v##*/}; r=${v%/*}; n=${r##*/}; r2=${r%/*}; loc=${r2##*/}; \
      for e in onnx onnx.json; do \
        curl -fsSLO "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/$v/$loc-$n-$q.$e" || exit 1; \
      done; \
    done
RUN mkdir -p /opt/kokoro/onnx && cd /opt/kokoro \
 && for f in config.json tokenizer.json tokenizer_config.json; do \
      curl -fsSLO "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/$f" || exit 1; \
    done \
 && curl -fsSL -o onnx/model_quantized.onnx "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/onnx/model_quantized.onnx"

FROM node:26-slim
WORKDIR /app
ENV ONNXRUNTIME_NODE_INSTALL_CUDA=skip
RUN apt-get update && apt-get install -y --no-install-recommends dumb-init tzdata && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force \
 && rm -rf node_modules/onnxruntime-node/bin/napi-v3/darwin node_modules/onnxruntime-node/bin/napi-v3/win32 node_modules/onnxruntime-node/bin/napi-v3/linux/arm64
COPY --from=builder /app/dist /app/dist
COPY --from=tts /opt/kokoro /opt/kokoro
COPY --from=tts /opt/piper /opt/piper
COPY --from=tts /opt/voices /opt/voices
RUN mkdir -p /data && chown node:node /data

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data \
    TZ=Europe/Zurich \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8
VOLUME /data

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/health').then(r=>process.exit(r.status===200?0:1)).catch(()=>process.exit(1))"

USER node
EXPOSE 3000
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/server.js"]
