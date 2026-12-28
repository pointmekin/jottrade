#!/bin/sh
# Replaces the database with the one of a backup. Run it in this folder: sh restore.sh <file>
set -eu

file="${1:?Usage: sh restore.sh <file>}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
tar -xf "$file" -C "$work" database.dump env

secret() {
	grep '^BETTER_AUTH_SECRET=' "$1"
}
if [ "$(secret "$work/env")" != "$(secret .env)" ]; then
	echo "The backup has another BETTER_AUTH_SECRET than .env. Copy it from the backup first:" >&2
	echo "  tar -xOf $file env" >&2
	exit 1
fi

docker compose stop app
docker compose up --detach --wait db
# It fills another database first, so the present data stays when this fails.
docker compose exec -T db sh -c '
	dropdb --username=jottrade --if-exists jottrade_restore &&
	createdb --username=jottrade jottrade_restore &&
	pg_restore --username=jottrade --dbname=jottrade_restore --exit-on-error
' <"$work/database.dump"
docker compose exec -T db psql --username=jottrade --dbname=postgres --quiet --set=ON_ERROR_STOP=1 \
	--command='DROP DATABASE jottrade WITH (FORCE)' \
	--command='ALTER DATABASE jottrade_restore RENAME TO jottrade'
docker compose up --detach --wait
echo "Restored $file."
