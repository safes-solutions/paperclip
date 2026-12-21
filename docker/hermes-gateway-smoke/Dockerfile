# syntax=docker/dockerfile:1.7@sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e
ARG HERMES_VERSION=1.0.8
FROM python:3.14.11-slim-bookworm@sha256:4d84f2ac464feeb211ba2fdc3e8766446938404b01ab71b16171404119d20b85 AS hermes-build
# Isolated smoke only. See ../daytona-runner/README.md for the open HTTPX advisory.
# PyPI stopped at 0.19.0. Use the reviewed Nous Research v1.0.8 source archive.
COPY requirements.txt /tmp/requirements.txt
RUN cp -a /usr/local /opt/hermes \
    && /opt/hermes/bin/python3.14 -m pip install --only-binary=:all: --no-cache-dir -r /tmp/requirements.txt
RUN python -c "import urllib.request; urllib.request.urlretrieve('https://codeload.github.com/NousResearch/hermes-agent/tar.gz/a6a705983d77be85fa50121eb5f7768f4f6c321d', '/tmp/hermes.tar.gz')" \
    && echo 'eb18b541bca1e2d770fdfba217aa4dff64ada7cb783e058952cb822010ed12a6  /tmp/hermes.tar.gz' | sha256sum -c -
# Upstream requires an editable source install so bundled runtime assets remain available.
RUN --network=none mkdir /opt/hermes/source \
    && tar -xzf /tmp/hermes.tar.gz -C /opt/hermes/source --strip-components=1 \
    && /opt/hermes/bin/python3.14 -m pip install --no-deps --no-build-isolation --no-cache-dir -e /opt/hermes/source \
    && /opt/hermes/bin/python3.14 -m pip check \
    && printf 'docker\n' > /opt/hermes/source/.install_method \
    && printf '%s\n' '{"schemaVersion":2,"commit":"a6a705983d77be85fa50121eb5f7768f4f6c321d","baseVersion":"1.0.8","distance":0,"distribution":"docker","source":"docker","updateMechanism":"external"}' > /opt/hermes/source/install-stamp.json

FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
ARG HERMES_VERSION

ENV DEBIAN_FRONTEND=noninteractive \
  HERMES_NPM_AUTO_SETUP=0

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    bash ca-certificates curl git jq libncursesw6 libreadline8 libsqlite3-0 tini \
  && rm -rf /var/lib/apt/lists/*

# Keep the npm launcher and provision its reviewed Python runtime at build time.
COPY --from=hermes-build /opt/hermes/ /opt/hermes/
RUN test "$HERMES_VERSION" = "1.0.8" \
  && npm install -g --ignore-scripts "hermes-agent@${HERMES_VERSION}" \
  && launcher="$(npm root -g)/hermes-agent" \
  && node -e "if (require(process.argv[1]).hermesAgent.upstreamCommit !== 'a6a705983d77be85fa50121eb5f7768f4f6c321d') process.exit(1)" "$launcher/package.json" \
  && mkdir -p "$launcher/runtime/hermes-agent" \
  && ln -s /opt/hermes "$launcher/runtime/hermes-agent/venv"

RUN useradd --create-home --shell /bin/bash --uid 10001 hermes \
  && mkdir -p /home/hermes/.hermes /home/hermes/workspace \
  && chown -R hermes:hermes /home/hermes

COPY entrypoint.sh /usr/local/bin/hermes-gateway-entrypoint
RUN chmod 0755 /usr/local/bin/hermes-gateway-entrypoint

USER hermes
WORKDIR /home/hermes/workspace

ENV HOME=/home/hermes \
  HERMES_HOME=/home/hermes/.hermes \
  XDG_CONFIG_HOME=/home/hermes/.config \
  XDG_CACHE_HOME=/home/hermes/.cache \
  XDG_DATA_HOME=/home/hermes/.local/share \
  API_SERVER_ENABLED=true \
  API_SERVER_HOST=0.0.0.0 \
  API_SERVER_PORT=8642 \
  NO_COLOR=1

RUN --network=none --mount=type=tmpfs,target=/tmp export HOME=/tmp HERMES_HOME=/tmp/.hermes \
  && /opt/hermes/bin/python3.14 -c "import aiohttp, anthropic, hermes_cli.main, sqlite3" \
  && hermes gateway run --help | grep -q -- '--replace' \
  && hermes gateway run --help | grep -q -- '--accept-hooks'

EXPOSE 8642

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/hermes-gateway-entrypoint"]
