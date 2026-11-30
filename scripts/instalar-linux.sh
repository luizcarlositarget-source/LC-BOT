#!/usr/bin/env bash
# Instala o LC BOT numa máquina Linux dedicada (Ubuntu/Debian, PC antigo, notebook ou Raspberry Pi 4/5 64 bits).
# Uso, na pasta do projeto:  sudo bash scripts/instalar-linux.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "$(id -u)" -ne 0 ]; then echo "Rode com sudo: sudo bash scripts/instalar-linux.sh"; exit 1; fi

echo "==> Instalando Docker (se ainda não tiver)"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker

echo "==> Criando .env com senhas aleatórias (se ainda não existir)"
if [ ! -f .env ]; then
  IP=$(hostname -I | awk '{print $1}')
  cat > .env <<ENV
JWT_SECRET=$(openssl rand -hex 32)
DB_PASSWORD=$(openssl rand -hex 16)
PUBLIC_URL=http://$IP:3001
ENV
fi

echo "==> Impedindo que a máquina durma (inclusive ao fechar a tampa do notebook)"
systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target >/dev/null 2>&1 || true
if [ -f /etc/systemd/logind.conf ]; then
  sed -i 's/^#\?HandleLidSwitch=.*/HandleLidSwitch=ignore/; s/^#\?HandleLidSwitchExternalPower=.*/HandleLidSwitchExternalPower=ignore/' /etc/systemd/logind.conf
  grep -q '^HandleLidSwitch=' /etc/systemd/logind.conf || echo 'HandleLidSwitch=ignore' >> /etc/systemd/logind.conf
fi

echo "==> Subindo o LC BOT (a primeira vez demora alguns minutos)"
docker compose up -d --build

echo "==> Aguardando o banco ficar pronto"
for i in $(seq 1 30); do
  if docker compose exec -T app node -e "require('pg');" >/dev/null 2>&1 && docker compose exec -T app node dist/seed.js; then break; fi
  sleep 3
done

IP=$(hostname -I | awk '{print $1}')
echo
echo "Pronto! Acesse de qualquer computador da rede: http://$IP:3001"
echo "Primeiro login: admin@lcbot.local / admin123  (troque a senha em Usuários)"
