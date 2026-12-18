#!/bin/sh
# Publish the static site to Cloudflare Workers.
# Needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in the environment.
set -eu
cd "$(dirname "$0")/.."

node scripts/check.js
site=$(mktemp -d ./_site.XXXXXXXX)
trap 'rm -rf "$site"' EXIT
cp index.html "$site/"
cp -R src public "$site/"

npx --yes cf@1.1.0 deploy "$site" "$@"
