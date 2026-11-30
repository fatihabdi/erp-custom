#!/usr/bin/env bash
# Menyiapkan demo di Codespace / Dev Container: .env, dependensi, migrasi, seed, data demo.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  cp .env.example .env
  secret=$(openssl rand -base64 48 | tr -d '\n')
  sed -i "s|^AUTH_SECRET=.*|AUTH_SECRET=${secret}|" .env
  sed -i "s|^DATABASE_URL=.*|DATABASE_URL=postgresql://erp:erp@db:5432/erp|" .env
  sed -i "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=demo12345|" .env
fi

npm install --no-audit --no-fund
npm run db:migrate
npm run db:seed
npm run db:seed:demo
echo "Siap. Jalankan: npm run dev"
