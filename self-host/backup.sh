#!/bin/sh
# Writes one file with the database and `.env`. Run it in this folder: sh backup.sh [folder]
set -eu
umask 077

folder="${1:-backups}"
mkdir -p "$folder"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

docker compose exec -T db pg_dump --username=jottrade --format=custom jottrade >"$work/database.dump"
cp .env "$work/env"
file="$folder/jottrade-$(date +%Y%m%d-%H%M%S).tar"
tar -cf "$file" -C "$work" database.dump env
echo "Wrote $file. It holds your secrets: keep it private."
