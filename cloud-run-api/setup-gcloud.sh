#!/usr/bin/env bash
# MaxRemont: finish Google Cloud IAM setup for GitHub Actions + Cloud Run.
# Safe to re-run. Does NOT create service-account keys or deploy a paid service.
set -Eeuo pipefail

PROJECT="maxremont"
NUMBER="1041139105265"
POOL="github-pool"
PROVIDER="github"
REPOSITORY="ValentinVolkov/maxprohome"
DEPLOY="maxremont-deploy@${PROJECT}.iam.gserviceaccount.com"
RUNTIME="maxremont-editor@${PROJECT}.iam.gserviceaccount.com"
WIF="projects/${NUMBER}/locations/global/workloadIdentityPools/${POOL}/providers/${PROVIDER}"
PRINCIPAL="principalSet://iam.googleapis.com/projects/${NUMBER}/locations/global/workloadIdentityPools/${POOL}/attribute.repository/${REPOSITORY}"

say(){ printf '\n==> %s\n' "$*"; }
die(){ echo "ERROR: $*" >&2; exit 1; }
trap 'echo "ERROR at line $LINENO. Fix the issue and rerun this script." >&2' ERR

command -v gcloud >/dev/null || die "Google Cloud CLI was not found. Run this in Google Cloud Shell."
say "Verifying project and active account"
gcloud config set project "$PROJECT" --quiet
ACTUAL_NUMBER="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
[[ "$ACTUAL_NUMBER" == "$NUMBER" ]] || die "Project number is $ACTUAL_NUMBER; expected $NUMBER"
echo "Google account: $(gcloud auth list --filter='status:ACTIVE' --format='value(account)' | head -n 1)"
echo "Project: $PROJECT ($NUMBER)"

say "Enabling required Google Cloud APIs (billing may be required)"
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com sheets.googleapis.com serviceusage.googleapis.com --project="$PROJECT" --quiet

say "Checking Workload Identity pool and OIDC provider"
if ! gcloud iam workload-identity-pools describe "$POOL" --project="$PROJECT" --location=global --format='value(name)' >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$POOL" --project="$PROJECT" --location=global --display-name="GitHub Actions Pool" --quiet
fi
if ! gcloud iam workload-identity-pools providers describe "$PROVIDER" --project="$PROJECT" --location=global --workload-identity-pool="$POOL" --format='value(name)' >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" \
    --project="$PROJECT" --location=global --workload-identity-pool="$POOL" \
    --display-name="GitHub Actions" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository=='${REPOSITORY}' && assertion.ref=='refs/heads/main'" \
    --quiet
fi
POOL_STATE="$(gcloud iam workload-identity-pools describe "$POOL" --project="$PROJECT" --location=global --format='value(state)')"
PROVIDER_STATE="$(gcloud iam workload-identity-pools providers describe "$PROVIDER" --project="$PROJECT" --location=global --workload-identity-pool="$POOL" --format='value(state)')"
[[ "$POOL_STATE" == ACTIVE && "$PROVIDER_STATE" == ACTIVE ]] || die "Pool/provider is not ACTIVE."
PROVIDER_CONDITION="$(gcloud iam workload-identity-pools providers describe "$PROVIDER" --project="$PROJECT" --location=global --workload-identity-pool="$POOL" --format='value(attributeCondition)')"
[[ "$PROVIDER_CONDITION" == *"ValentinVolkov/maxprohome"* && "$PROVIDER_CONDITION" == *"refs/heads/main"* ]] || die "Provider condition is not restricted to main branch of the expected repository. Inspect its configuration manually."
echo "OIDC provider: $WIF"

say "Checking service accounts"
for ACCOUNT in maxremont-deploy maxremont-editor; do
  EMAIL="${ACCOUNT}@${PROJECT}.iam.gserviceaccount.com"
  if ! gcloud iam service-accounts describe "$EMAIL" --project="$PROJECT" --format='value(email)' >/dev/null 2>&1; then
    gcloud iam service-accounts create "$ACCOUNT" --project="$PROJECT" --display-name="$ACCOUNT" --quiet
  fi
  echo "Found: $EMAIL"
done

say "Granting GitHub OIDC identity access to deployer"
gcloud iam service-accounts add-iam-policy-binding "$DEPLOY" \
  --project="$PROJECT" \
  --role="roles/iam.workloadIdentityUser" \
  --member="$PRINCIPAL" --quiet >/dev/null

say "Granting deployer only needed project-wide deployment roles"
for ROLE in roles/run.sourceDeveloper roles/run.admin roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT" \
    --member="serviceAccount:${DEPLOY}" --role="$ROLE" --quiet >/dev/null
  echo "Granted $ROLE to $DEPLOY"
done

say "Allowing deployer to attach the runtime service account"
gcloud iam service-accounts add-iam-policy-binding "$RUNTIME" \
  --project="$PROJECT" \
  --member="serviceAccount:${DEPLOY}" \
  --role="roles/iam.serviceAccountUser" --quiet >/dev/null

say "Finding and authorizing the Cloud Build service account"
BUILD_EMAIL="$(gcloud builds get-default-service-account --project="$PROJECT" --format='value(serviceAccountEmail)' 2>/dev/null || true)"
# This command can print the email as plain text in some gcloud versions.
if [[ ! "$BUILD_EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+$ ]]; then
  BUILD_EMAIL="$(gcloud builds get-default-service-account --project="$PROJECT" 2>/dev/null | grep -Eo '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.gserviceaccount\.com' | head -n 1 || true)"
fi
if [[ -z "$BUILD_EMAIL" ]]; then
  BUILD_EMAIL="${NUMBER}-compute@developer.gserviceaccount.com"
  echo "Default build identity could not be queried; checking Compute default: $BUILD_EMAIL"
fi
gcloud iam service-accounts describe "$BUILD_EMAIL" --project="$PROJECT" --format='value(email)' >/dev/null || die "Build identity $BUILD_EMAIL not found. Inspect Cloud Build Settings."
gcloud projects add-iam-policy-binding "$PROJECT" \
  --member="serviceAccount:${BUILD_EMAIL}" --role="roles/run.builder" --quiet >/dev/null

say "All IAM configuration commands succeeded"
printf '\nGitHub repository: https://github.com/%s\n' "$REPOSITORY"
printf 'GCP_WIF_PROVIDER=%s\n' "$WIF"
printf 'GCP_DEPLOYER_SERVICE_ACCOUNT=%s\n' "$DEPLOY"
printf 'GCP_RUNTIME_SERVICE_ACCOUNT=%s\n' "$RUNTIME"
printf 'GCP_PROJECT_ID=%s\n' "$PROJECT"
printf 'Build account: %s\n' "$BUILD_EMAIL"
echo ""
echo "NEXT:"
echo "1. Share Google Sheet 1_RFf3ZEq-bwRL70iwf2LhhESl4kZIYefNgPDa9KzPo0 with $RUNTIME (Editor)."
echo "2. Run GitHub Actions workflow 'Deploy MaxRemont Admin API to Google Cloud Run'."
echo "3. Add deployed Cloud Run service URL to assets/js/admin-config.js."
echo "No service was deployed by this setup script."
