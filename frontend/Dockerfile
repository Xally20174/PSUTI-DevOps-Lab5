FROM nginx:1.27-alpine

# Конфигурация nginx: статика SPA + проксирование API на backend.
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Собранных артефактов нет: фронтенд — статические файлы без сборки.
COPY public/ /usr/share/nginx/html/

EXPOSE 80
