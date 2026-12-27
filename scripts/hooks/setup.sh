#!/usr/bin/env bash
# Installs the pinned gitleaks inside the git directory and turns on .githooks/.
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
source scripts/hooks/gitleaks-version.sh

case "$(uname -s)-$(uname -m)" in
	Darwin-arm64)
		platform="darwin_arm64"
		checksum="b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5"
		;;
	Darwin-x86_64)
		platform="darwin_x64"
		checksum="dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709"
		;;
	Linux-aarch64)
		platform="linux_arm64"
		checksum="e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080"
		;;
	Linux-x86_64)
		platform="linux_x64"
		checksum="551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb"
		;;
	*)
		echo "No pinned gitleaks for $(uname -s) $(uname -m)." >&2
		exit 1
		;;
esac

if [ ! -x "$GITLEAKS_BIN" ]; then
	download="$(mktemp -d)"
	trap 'rm -rf "$download"' EXIT
	archive="$download/gitleaks.tar.gz"
	curl -fsSL -o "$archive" "https://github.com/gitleaks/gitleaks/releases/download/v$GITLEAKS_VERSION/gitleaks_${GITLEAKS_VERSION}_$platform.tar.gz"
	echo "$checksum  $archive" | shasum -a 256 -c - >/dev/null
	mkdir -p "$GITLEAKS_DIR"
	tar -xzf "$archive" -C "$GITLEAKS_DIR" gitleaks
fi

git config core.hooksPath .githooks
echo "Secret scan is on: gitleaks $GITLEAKS_VERSION runs before each commit."
