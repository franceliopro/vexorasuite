services:
  traffic-manager:
    build:
      context: ../..
      dockerfile: apps/traffic-manager/Dockerfile
    restart: unless-stopped
    environment:
      NODE_ENV: production
      PORT: 3001
      DATABASE_URL: postgresql://vexora:Francelio,--(02050810_@postgres:5432/vexorasuite
      NEXT_PUBLIC_API_URL: https://api.vexorasuite.com.br
      NEXT_PUBLIC_TRAFFIC_URL: https://traffic.vexorasuite.com.br
    ports:
      - "3001:3001"
    labels:
      - "traefik.enable=true"
      - "traefik.http.services.traffic-manager.loadbalancer.server.port=3001"
      - "traefik.http.routers.traffic-manager.rule=Host(`traffic.vexorasuite.com.br`)"
      - "traefik.http.routers.traffic-manager.tls.certresolver=letsencrypt"