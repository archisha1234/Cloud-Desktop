FROM ubuntu:20.04
ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y \
    novnc websockify xvfb x11vnc gedit xterm wget \
    && rm -rf /var/lib/apt/lists/*

RUN wget -q https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb && \
    apt-get update && apt-get install -y ./google-chrome-stable_current_amd64.deb && \
    rm google-chrome-stable_current_amd64.deb && \
    rm -rf /var/lib/apt/lists/*

RUN ln -sf /usr/share/novnc/vnc.html /usr/share/novnc/index.html

EXPOSE 6080

CMD Xvfb :1 -screen 0 1280x720x24 & \
    sleep 1 && x11vnc -display :1 -nopw -listen localhost -xkb -forever & \
    sleep 1 && websockify --web /usr/share/novnc 6080 localhost:5900 & \
    sleep 2 && eval "$APP_CMD"