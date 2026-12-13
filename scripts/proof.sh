#!/usr/bin/env bash
# Runs one command, prints its output, and appends it, masked, to a proof file.
# Usage: bash scripts/proof.sh <name> <command> [args...]
# The word "forge" as the command runs the workspace's Forge CLI. The command runs in
# $PROOF_CWD (default: the repository root). Proof lands in $PROOF_DIR/<name>.txt.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
dir="${PROOF_DIR:-$root/docs/superpowers/plans/2026-12-13-plan-1-evidence}"
cwd="${PROOF_CWD:-$root}"
name="${1:?usage: proof.sh <name> <command> [args...]}"
shift
shown="$*"
if [ "${1:-}" = forge ]; then
  shift
  set -- node "$root/node_modules/@forge/cli/out/bin/cli.js" "$@"
fi
mkdir -p "$dir"
out="$(mktemp)"
(cd "$cwd" && "$@") >"$out" 2>&1 </dev/null
code=$?
{
  printf '=== %s | exit %s\n$ %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$code" "$shown"
  cat "$out"
  echo
} | bash "$here/mask.sh" | tee -a "$dir/$name.txt"
rm -f "$out"
exit "$code"
