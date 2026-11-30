#!/usr/bin/env bash
set -e

cd "$(dirname "$0")/vocab_mountain_app"

# Ensure dockerized DB is running if docker is available
if command -v docker >/dev/null 2>&1; then
  echo "🐳 Ensuring Docker PostgreSQL container is running..."
  docker compose up -d db >/dev/null 2>&1 || true
fi

echo "================================================="
echo "🏔️  Launching Vocab Mountain..."
echo "================================================="

node apps/server/src/index.js

