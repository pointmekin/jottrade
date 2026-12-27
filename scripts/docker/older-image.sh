#!/usr/bin/env bash
# Gets the image that image:check updates from, as jottrade:older, and the
# journal.ts of that version, as scripts/docker/journal.older.ts.
#
#   older-image.sh <commit>
#
# It is the last released image. While no release exists, it builds <commit>.
set -euo pipefail

commit="$1"
repository="ghcr.io/pointmekin/jottrade"
ref=""

# A release checks its image before it publishes it, so its own tag has none yet.
for tag in $(git tag --list 'v*' --sort=-version:refname); do
	if [ "$tag" != "${GITHUB_REF_NAME:-}" ] && docker pull "$repository:${tag#v}"; then
		docker tag "$repository:${tag#v}" jottrade:older
		ref="$tag"
		break
	elif [ "$tag" != "${GITHUB_REF_NAME:-}" ]; then
		echo "::warning::The image of $tag is not available. Is the package public?"
	fi
done

if [ -z "$ref" ]; then
	echo "No released image. Building $commit."
	ref="$commit"
	source="$(mktemp -d)"
	trap 'git worktree remove --force "$source"' EXIT
	git worktree add --detach "$source" "$commit"
	# A commit from before the first Dockerfile needs the files that make the image.
	if [ ! -f "$source/Dockerfile" ]; then
		tar -cf - Dockerfile .dockerignore scripts src/db/health.ts src/routes/api/health.ts |
			tar -xf - -C "$source"
	fi
	docker buildx build --load --tag jottrade:older "$source"
fi

git show "$ref:scripts/docker/journal.ts" >scripts/docker/journal.older.ts 2>/dev/null ||
	cp scripts/docker/journal.ts scripts/docker/journal.older.ts
echo "jottrade:older is $ref."
