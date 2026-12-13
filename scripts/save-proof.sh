#!/usr/bin/env bash
# Appends stdin, masked, to a proof file: for text read from a browser page or a REST reply.
# Usage: bash scripts/save-proof.sh <name> "<what this is>" < captured.txt
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
dir="${PROOF_DIR:-$root/docs/superpowers/plans/2026-12-13-plan-1-evidence}"
name="${1:?usage: save-proof.sh <name> \"<what>\" < file}"
what="${2:-}"
mkdir -p "$dir"
{
  printf '=== %s\n# %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$what"
  cat
  echo
} | bash "$here/mask.sh" | tee -a "$dir/$name.txt"
