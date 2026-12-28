#!/usr/bin/env bash
set -euo pipefail

SERVICE_NAME="${GCP_SERVICE_NAME:-it0-landing}"
REGION="${GCP_REGION:-europe-west1}"
PROJECT_ID="${GCP_PROJECT_ID:-}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

if ! command -v gcloud >/dev/null 2>&1; then
  echo "gcloud CLI is not installed. Install it from https://cloud.google.com/sdk/docs/install" >&2
  exit 1
fi

cd "${REPO_ROOT}"
./node_modules/.bin/vp run --filter @t3tools/marketing build

DEPLOY_ARGS=(
  run deploy "${SERVICE_NAME}"
  --source "${SCRIPT_DIR}"
  --region "${REGION}"
  --allow-unauthenticated
  --port 8080
  --memory 128Mi
  --cpu 1
  --min-instances 0
  --max-instances 3
  --concurrency 80
  --quiet
)

if [[ -n "${PROJECT_ID}" ]]; then
  DEPLOY_ARGS+=(--project "${PROJECT_ID}")
fi

gcloud "${DEPLOY_ARGS[@]}"
