#!/usr/bin/env bash
# Smoke-test the running stack: ingest two transcripts, then ls/cat/grep.
# Usage:  ./scripts/demo.sh            (defaults to http://localhost:3000)
#         BASE_URL=http://host:3000 ./scripts/demo.sh
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"

post() {
  curl -fsS -X POST "$BASE_URL/transcripts" \
    -H 'content-type: application/json' \
    --data-binary "@$1"
}

echo "== Ingesting Apollo kickoff =="
ID=$(post "$HERE/examples/transcript-apollo.json" | sed -E 's/.*"id":"([^"]+)".*/\1/')
echo "transcript id: $ID"

echo "== Ingesting Apollo follow-up =="
post "$HERE/examples/transcript-apollo-followup.json" >/dev/null
echo

echo "== Waiting for background processing =="
sleep 4

echo "== GET /transcripts/$ID =="
curl -fsS "$BASE_URL/transcripts/$ID" | tee /dev/stderr; echo

echo "== ls / =="
curl -fsS "$BASE_URL/memories/ls"; echo
echo "== ls /projects =="
curl -fsS "$BASE_URL/memories/ls?path=projects"; echo
echo "== grep deadline =="
curl -fsS "$BASE_URL/memories/grep?pattern=deadline&i=true"; echo
