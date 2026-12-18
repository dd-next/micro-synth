#!/bin/sh
# Compare what the live site serves with this checkout, file by file.
# Usage: SITE_URL=https://micro-synth.ddbuild.dev sh deploy/verify-cloudflare.sh
set -eu
cd "$(dirname "$0")/.."

origin=${SITE_URL:?set SITE_URL to the address of the live site}
origin=${origin%/}
response=$(mktemp)
trap 'rm -f "$response"' EXIT

verify() {
  # "/" stands for index.html: the asset server redirects /index.html to /.
  for file in / src/*.js src/*.css public/*; do
    path=${file#/}
    status=$(curl -sS --max-time 12 -o "$response" -w '%{http_code}' "$origin/$path") || return 1
    if [ "$status" != 200 ] || ! cmp -s "$response" "${path:-index.html}"; then
      echo "Unexpected response from /$path (HTTP $status)"
      return 1
    fi
  done
}

# Allow for propagation to the edge serving the runner.
for delay in 0 5 10 20 30; do
  sleep "$delay"
  if verify; then
    echo "Verified $origin against the checkout"
    exit 0
  fi
done
exit 1
