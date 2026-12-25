# Ubuntu 22.04, so that the AppImage starts on whatever is not older than it
FROM ubuntu:22.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
  build-essential ca-certificates curl file libayatana-appindicator3-dev \
  librsvg2-dev libssl-dev libwebkit2gtk-4.1-dev patchelf pkg-config wget xdg-utils
RUN curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
  && apt-get install -y nodejs && npm install -g @tauri-apps/cli@2.13.1
RUN curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal
ENV PATH=/root/.cargo/bin:$PATH
# There is no FUSE in a container
ENV APPIMAGE_EXTRACT_AND_RUN=1
WORKDIR /desktop
