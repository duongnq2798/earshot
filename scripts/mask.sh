#!/usr/bin/env bash
# Copies stdin to stdout with site hostnames, web trigger URLs, account IDs, cloud IDs
# and email addresses masked (rules in mask.sed).
# Usage: bash scripts/mask.sh < raw.log >> proof.txt
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
sed -E -f "$here/mask.sed"
