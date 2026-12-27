# The binary lives in the shared git directory, so all worktrees use one copy.
GITLEAKS_VERSION="8.30.1"
GITLEAKS_DIR="$(git rev-parse --path-format=absolute --git-common-dir)/tools/gitleaks-$GITLEAKS_VERSION"
GITLEAKS_BIN="$GITLEAKS_DIR/gitleaks"
