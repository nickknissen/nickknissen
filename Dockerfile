FROM nginx:alpine

COPY nginx-client-ip.conf /etc/nginx/conf.d/client-ip.conf

COPY index.html /usr/share/nginx/html/index.html
COPY projects.html /usr/share/nginx/html/projects.html
COPY privacy/ /usr/share/nginx/html/privacy/
COPY media/ /usr/share/nginx/html/media/

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://localhost/ || exit 1
