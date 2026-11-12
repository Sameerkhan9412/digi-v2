# syntax=docker/dockerfile:1.7
# Daily PostgreSQL backups for the VPS environments (runbook: docs/runbooks/deploy.md).
# Same major version as the server, so pg_dump / pg_restore always match.
FROM postgres:16-alpine
# aws-cli: optional off-site copy to any S3-compatible bucket (AWS S3, Cloudflare R2, Backblaze B2).
RUN apk add --no-cache aws-cli tini
COPY --chmod=755 backup.sh scheduler.sh /usr/local/bin/
VOLUME /backups
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["scheduler.sh"]
