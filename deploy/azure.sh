#!/usr/bin/env bash
# Puts the API server on Azure App Service. Run it in the Azure Cloud Shell, shell.azure.com, as Bash.
# Safe to run again: it updates what is there. docs/DEPLOY.md explains when this is worth it.
set -euo pipefail

NAME=${NAME:-krikbuzz-live-api}
GROUP=krikbuzz
IMAGE=ghcr.io/arjunx156/krikbuzz-server:latest
SITE=https://krikbuzz-match.vercel.app
# Singapore is next to the database. A student subscription only allows some regions, so there is
# a list, nearest first.
REGIONS=${REGIONS:-southeastasia malaysiawest indonesiacentral centralindia southindia eastasia}

ask() { # name, question. Typed values are not shown and never end up in the shell's history.
  local value
  read -rsp "$2: " value </dev/tty
  echo
  printf -v "$1" %s "$value"
}

ask DATABASE_URL 'Session pooler address, without the password'
ask PGPASSWORD 'Database password'
ask GROQ_API_KEY 'Groq key (Enter for none)'
ask GEMINI_API_KEY 'Gemini key (Enter for none)'
[[ $DATABASE_URL == postgres* && -n $PGPASSWORD ]] || { echo 'The first two are needed.'; exit 1; }

az provider register --namespace Microsoft.Web --wait

region=$(az appservice plan list --query "[?name=='$GROUP'].location | [0]" --output tsv)
if [[ -z $region ]]; then
  for region in $REGIONS none; do
    [[ $region != none ]] || { echo 'No region on the list allows the B1 plan.'; exit 1; }
    echo "Trying $region"
    az group create --name "$GROUP-$region" --location "$region" --output none &&
      az appservice plan create --name "$GROUP" --resource-group "$GROUP-$region" \
        --location "$region" --is-linux --sku B1 --output none && break
  done
fi
group=$(az appservice plan list --query "[?name=='$GROUP'].resourceGroup | [0]" --output tsv)

app=(--name "$NAME" --resource-group "$group")
az webapp show "${app[@]}" --output none 2>/dev/null ||
  az webapp create "${app[@]}" --plan "$GROUP" --container-image-name "$IMAGE" --https-only true --output none

# keep the secret from an earlier run, or everybody is logged out
JWT_SECRET=$(az webapp config appsettings list "${app[@]}" --query "[?name=='JWT_SECRET'].value | [0]" --output tsv)
JWT_SECRET=${JWT_SECRET:-$(openssl rand -hex 32)}

settings=$(mktemp)
trap 'rm -f "$settings"' EXIT
export DATABASE_URL PGPASSWORD GROQ_API_KEY GEMINI_API_KEY JWT_SECRET SITE region
jq -n '{
  WEBSITES_PORT: "8080", PORT: "8080", NODE_ENV: "production", REGION: env.region,
  CORS_ORIGINS: "\(env.SITE),http://localhost:3000", CLIENT_IP_HEADER: "x-client-ip",
  DATABASE_URL: env.DATABASE_URL, PGPASSWORD: env.PGPASSWORD, JWT_SECRET: env.JWT_SECRET,
  GROQ_API_KEY: env.GROQ_API_KEY, GEMINI_API_KEY: env.GEMINI_API_KEY
} | with_entries(select(.value != ""))' >"$settings"
az webapp config appsettings set "${app[@]}" --settings "@$settings" --output none
az webapp config set "${app[@]}" --always-on true --web-sockets-enabled true --ftps-state Disabled --output none

host=$(az webapp show "${app[@]}" --query defaultHostName --output tsv)
echo "Starting https://$host"
for _ in {1..40}; do
  sleep 10
  if curl --fail --silent --max-time 10 "https://$host/api/health/deep"; then
    echo
    echo "Ready: https://$host"
    exit 0
  fi
done
echo "No answer yet. See what it says: az webapp log tail ${app[*]}"
exit 1
