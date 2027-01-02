#!/usr/bin/env bash
# Runs a command while no other checkout on this computer runs one through this
# script. See "One heavy check at a time" in docs/quality-gate.md.
set -euo pipefail

# A CI runner has the computer for itself. An agent tool that already holds the
# lock sets AGENT_HEAVY_LOCK_HELD, and a second wait here would never end.
if [ -n "${CI:-}" ] || [ "${AGENT_HEAVY_LOCK_HELD:-}" = 1 ]; then
	exec "$@"
fi

state="${AGENT_LOCK_DIR:-$HOME/.local/state}"
mkdir -p "$state"
lock="$state/agent-heavy-checks.lock"

# macOS has lockf, and Linux has flock.
if command -v lockf >/dev/null; then
	wait_for_lock() { lockf 9; }
	try_lock() { lockf -s -t 0 9; }
elif command -v flock >/dev/null; then
	wait_for_lock() { flock 9; }
	try_lock() { flock -n 9; }
else
	echo "Warning: no lockf or flock. Other checks can run at the same time." >&2
	exec "$@"
fi

# Append mode keeps the text of the current holder until this process gets the lock.
exec 9>>"$lock"
if ! try_lock; then
	echo "Waiting for another heavy check: $(cat "$lock")" >&2
	echo "This command starts by itself. Do not stop the other check, and do not delete the lock file." >&2
	wait_for_lock
fi
echo "$PWD: $*" >"$lock"

# The system releases the lock when the command ends, also after a crash,
# because the command keeps descriptor 9.
export AGENT_HEAVY_LOCK_HELD=1
exec "$@"
