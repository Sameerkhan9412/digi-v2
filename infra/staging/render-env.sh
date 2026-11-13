#!/usr/bin/env bash
# Prints the server's .env (secrets + settings) from environment variables that the deploy
# workflow fills from GitHub environment secrets and variables (runbook: "Secrets").
# GitHub is the single source of truth: change a secret there, redeploy, done.
#
# Every value is single-quoted so Docker Compose takes it literally ($ in bcrypt hashes,
# & in URLs). Values may not contain single quotes or newlines; generate secrets with
# `openssl rand -hex 32`.
set -Eeuo pipefail

REQUIRED=(
  IMAGE_REGISTRY WEB_DOMAIN API_DOMAIN ACME_EMAIL
  POSTGRES_PASSWORD REDIS_PASSWORD JWT_ACCESS_SECRET OTP_HMAC_SECRET MAILPIT_PASSWORD_HASH
)
OPTIONAL=(
  LOG_LEVEL TRUST_PROXY_HOPS MAILPIT_USER
  GOOGLE_CLIENT_IDS GOOGLE_WEB_CLIENT_ID
  CLOUDINARY_CLOUD_NAME CLOUDINARY_API_KEY CLOUDINARY_API_SECRET
  SMTP_URL MAIL_FROM
  SENTRY_DSN_BACKEND SENTRY_DSN_WEB
  RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET RAZORPAY_WEBHOOK_SECRET
  INVOICE_LEGAL_NAME INVOICE_GSTIN INVOICE_ADDRESS INVOICE_EMAIL INVOICE_SAC
  BACKUP_TIME BACKUP_RETENTION_DAYS BACKUP_HEARTBEAT_URL
  BACKUP_S3_BUCKET BACKUP_S3_ENDPOINT BACKUP_S3_PREFIX BACKUP_S3_REGION
  BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY
  SITES_ROOT_DOMAIN SITES_CNAME_TARGET SITES_SERVER_IP
  MEILI_MASTER_KEY MEILI_SEARCH_KEY
)

errors=()
for name in "${REQUIRED[@]}"; do
  [[ -n "${!name:-}" ]] || errors+=("$name is required")
done
# Used inside URLs (postgresql://digimart:<password>@…), so keep them URL-safe.
for name in POSTGRES_PASSWORD REDIS_PASSWORD; do
  [[ -z "${!name:-}" || "${!name}" =~ ^[A-Za-z0-9_-]{24,}$ ]] ||
    errors+=("$name must be 24+ letters, digits, _ or - (openssl rand -hex 32)")
done
for name in JWT_ACCESS_SECRET OTP_HMAC_SECRET; do
  value="${!name:-}"
  [[ -z "$value" || ${#value} -ge 32 ]] || errors+=("$name must be 32+ characters")
done
[[ -z "${MEILI_MASTER_KEY:-}" || ${#MEILI_MASTER_KEY} -ge 16 ]] ||
  errors+=("MEILI_MASTER_KEY must be 16+ characters (openssl rand -hex 32)")
[[ -z "${JWT_ACCESS_SECRET:-}" || "${JWT_ACCESS_SECRET}" != "${OTP_HMAC_SECRET:-}" ]] ||
  errors+=("JWT_ACCESS_SECRET and OTP_HMAC_SECRET must differ")
for name in WEB_DOMAIN API_DOMAIN; do
  [[ -z "${!name:-}" || "${!name}" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] ||
    errors+=("$name must be a bare host name like staging.example.com (no https://)")
done

for name in "${REQUIRED[@]}" "${OPTIONAL[@]}"; do
  value="${!name:-}"
  if [[ "$value" == *"'"* || "$value" == *$'\n'* ]]; then
    errors+=("$name may not contain single quotes or newlines")
  fi
done

# Payments need all three Razorpay values, test keys on staging, and our GST identity.
razorpay_set=0
for name in RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET RAZORPAY_WEBHOOK_SECRET; do
  if [[ -n "${!name:-}" ]]; then razorpay_set=$((razorpay_set + 1)); fi
done
if ((razorpay_set > 0 && razorpay_set < 3)); then
  errors+=("set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET together")
fi
if ((razorpay_set == 3)); then
  [[ "${RAZORPAY_KEY_ID}" == rzp_test_* ]] ||
    errors+=("staging must use Razorpay TEST keys (rzp_test_...)")
  for name in INVOICE_LEGAL_NAME INVOICE_GSTIN INVOICE_ADDRESS; do
    [[ -n "${!name:-}" ]] || errors+=("$name is required when payments are enabled")
  done
fi

if ((${#errors[@]} > 0)); then
  printf '::error::%s\n' "${errors[@]}" >&2
  exit 1
fi

echo "# Rendered by .github/workflows/deploy-staging.yml from GitHub secrets. Do not edit here."
for name in "${REQUIRED[@]}" "${OPTIONAL[@]}"; do
  value="${!name:-}"
  if [[ -n "$value" ]]; then printf "%s='%s'\n" "$name" "$value"; fi
done
# Meilisearch (ADR-0020) is a compose profile: running it follows from having its key.
if [[ -n "${MEILI_MASTER_KEY:-}" ]]; then echo "COMPOSE_PROFILES='search'"; fi
