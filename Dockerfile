FROM node:22-bookworm AS node-runtime
FROM rust:bookworm
COPY --from=node-runtime /usr/local /usr/local
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
  build-essential curl ca-certificates pkg-config libssl-dev libgtk-3-dev \
  libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev \
  libxdo-dev libx11-dev xvfb x11vnc fluxbox novnc websockify \
  dbus-x11 xdg-desktop-portal xdg-desktop-portal-gtk fonts-dejavu fonts-liberation && rm -rf /var/lib/apt/lists/*
RUN ln -sf /usr/share/novnc/vnc.html /usr/share/novnc/index.html
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN chmod +x /app/docker/entrypoint.sh
EXPOSE 6080
CMD ["bash", "/app/docker/entrypoint.sh"]
