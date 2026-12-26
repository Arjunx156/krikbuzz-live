#!/usr/bin/env bash
# Puts the API server on Azure App Service. Run it in the Azure Cloud Shell, shell.azure.com, as Bash.
# Run it again to put the newest version there. docs/DEPLOY.md explains when this is worth it.
set -euo pipefail

NAME=${NAME:-krikbuzz-live-api}
GROUP=krikbuzz
IMAGE=arjunx156/krikbuzz-server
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

echo 'If the server is already on Azure, Enter keeps the value it has.'
ask DATABASE_URL 'Session pooler address, without the password'
ask PGPASSWORD 'Database password'
ask GROQ_API_KEY 'Groq key (Enter for none)'
ask GEMINI_API_KEY 'Gemini key (Enter for none)'
ask JWT_SECRET 'JWT_SECRET of the server you are moving from (Enter for a new one)'
ask EMAIL 'Your email address, to hear when the server is down (Enter for no emails)'

[[ -z $JWT_SECRET || ${#JWT_SECRET} -ge 32 ]] || { echo 'That JWT_SECRET is too short. Was it cut off?'; exit 1; }

# One exact version, v12-1a2b3c4. With :latest, any restart could bring in code nobody has looked at.
token=$(curl --fail --silent --show-error "https://ghcr.io/token?scope=repository:$IMAGE:pull" | jq -r .token)
newest=$(curl --fail --silent --show-error --header "Authorization: Bearer $token" "https://ghcr.io/v2/$IMAGE/tags/list" |
  jq -re '[.tags[] | select(test("^v[0-9]+-"))] | max_by(.[1:] | split("-")[0] | tonumber)') ||
  { echo "No version of $IMAGE yet."; exit 1; }
VERSION=${VERSION:-$newest}
IMAGE=ghcr.io/$IMAGE:$VERSION
echo "Version $VERSION"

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

region=${region,,}; region=${region// /} # Azure calls it Malaysia West when it lists the plan

app=(--name "$NAME" --resource-group "$group")
saved=$(az webapp config appsettings list "${app[@]}" --query '[].name' --output tsv 2>/dev/null) || saved=
known() { [[ -n ${!1} ]] || grep -qx "$1" <<<"$saved"; }
if ! known DATABASE_URL || ! known PGPASSWORD; then echo 'A new server needs the first two.'; exit 1; fi
# logins and wicket alerts are signed with it, so a server that takes over needs the same one
known JWT_SECRET || JWT_SECRET=$(openssl rand -hex 32)
az webapp show "${app[@]}" --output none 2>/dev/null ||
  az webapp create "${app[@]}" --plan "$GROUP" --container-image-name "$IMAGE" --https-only true --output none

settings=$(mktemp)
trap 'rm -f "$settings"' EXIT
export DATABASE_URL PGPASSWORD GROQ_API_KEY GEMINI_API_KEY JWT_SECRET SITE region
jq -n '{
  WEBSITES_PORT: "8080", PORT: "8080", NODE_ENV: "production", REGION: env.region,
  CORS_ORIGINS: "\(env.SITE),http://localhost:3000", CLIENT_IP_HEADER: "client-ip",
  WEBSITE_HEALTHCHECK_MAXPINGFAILURES: "3",
  DATABASE_URL: env.DATABASE_URL, PGPASSWORD: env.PGPASSWORD, JWT_SECRET: env.JWT_SECRET,
  GROQ_API_KEY: env.GROQ_API_KEY, GEMINI_API_KEY: env.GEMINI_API_KEY
} | with_entries(select(.value != ""))' >"$settings" # what is left out stays as it is
az webapp config appsettings set "${app[@]}" --settings "@$settings" --output none
az webapp log config "${app[@]}" --docker-container-logging filesystem --output none
az webapp update "${app[@]}" --client-affinity-enabled false --output none # its cookies are for several servers
az webapp config set "${app[@]}" --linux-fx-version "DOCKER|$IMAGE" --always-on true --web-sockets-enabled true \
  --ftps-state Disabled --generic-configurations '{"healthCheckPath": "/api/health/deep"}' --output none

email_when_down() { # Azure asks the address above once a minute, and three failures in a row count
  az provider register --namespace Microsoft.Insights --wait
  az monitor action-group create --name "$GROUP" --resource-group "$group" --short-name "$GROUP" \
    --action email owner "$EMAIL" --output none
  az monitor metrics alert create --name "$NAME-is-down" --resource-group "$group" \
    --scopes "$(az webapp show "${app[@]}" --query id --output tsv)" --condition 'avg HealthCheckStatus < 100' \
    --window-size 5m --evaluation-frequency 1m --action "$GROUP" --output none
}
if [[ -n $EMAIL ]]; then
  email_when_down || echo 'The emails could not be set up. The server does not need them.'
fi

host=$(az webapp show "${app[@]}" --query defaultHostName --output tsv)
echo "Starting https://$host"
for _ in {1..40}; do
  sleep 10
  # the old version answers until the new one is up
  running=$(curl --fail --silent --max-time 10 "https://$host/api/status" | jq -r .commit) || continue
  if [[ $running == "${VERSION#*-}" ]] && curl --fail --silent --max-time 10 "https://$host/api/health/deep"; then
    echo
    echo "Ready: https://$host"
    exit 0
  fi
done
echo "No answer yet. See what it says: az webapp log tail ${app[*]}"
exit 1
