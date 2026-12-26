# pg_dump (matches the postgres:16 server) + rclone for S3 upload (Garage).
FROM postgres:16-alpine
RUN apk add --no-cache rclone \
 && adduser -S -D -H -u 10001 backup
COPY backup.sh /usr/local/bin/backup.sh
RUN chmod 0755 /usr/local/bin/backup.sh
USER backup
ENTRYPOINT ["/usr/local/bin/backup.sh"]
