#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$SCRIPT_DIR/vocab_mountain_app"

# Ensure dockerized DB is up if docker is present
if command -v docker >/dev/null 2>&1; then
  docker compose -f "$APP_DIR/docker-compose.yml" up -d db >/dev/null 2>&1 || true
fi

cd "$APP_DIR"
node scripts/import_data.js "$@"
