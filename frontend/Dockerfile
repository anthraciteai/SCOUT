# Runtime image only. The static site is built on the host (or in CI)
# and copied in, so this image does not run npm.
#
#   cd frontend && npm ci && npm run build
#   docker build -t scout-frontend:latest frontend
#
FROM nginx:1.27-alpine

# Default matches the host-network backend in docker-compose.yml.
# Override in Kubernetes / the GPU compose overlay.
ENV BACKEND_UPSTREAM=http://host.docker.internal:8000

COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY dist /usr/share/nginx/html

EXPOSE 80
