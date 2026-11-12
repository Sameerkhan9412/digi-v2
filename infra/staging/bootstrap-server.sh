#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 VPS for Digimart 360 staging (runbook step 3).
# Run as root, passing the GitHub Actions public key:
#
#   sudo bash bootstrap-server.sh "ssh-ed25519 AAAA... github-actions-staging"
#
# Installs Docker, creates the `deploy` user (root's SSH keys + the GitHub Actions key), sets
# up a firewall (22, 80, 443 only), automatic security updates, swap and /opt/digimart.
# Idempotent: safe to run again.
set -Eeuo pipefail

CI_KEY="${1:-}"
[[ $EUID -eq 0 ]] || {
  echo "Run as root (sudo)."
  exit 1
}
[[ "$CI_KEY" == ssh-* ]] || {
  echo "Usage: $0 \"<GitHub Actions public key>\""
  exit 1
}
# shellcheck disable=SC1091
. /etc/os-release
[[ "$ID" == "ubuntu" ]] || echo "Warning: written for Ubuntu 24.04; this is $PRETTY_NAME"

echo "==> Packages and automatic security updates"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get upgrade -yq
apt-get install -yq ca-certificates curl gnupg ufw fail2ban unattended-upgrades jq
dpkg-reconfigure -f noninteractive unattended-upgrades

echo "==> Docker Engine and the Compose plugin (official Docker repository)"
if ! command -v docker > /dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
# Rotate container logs by default; keep containers running while the daemon upgrades.
printf '%s\n' '{' \
  '  "log-driver": "json-file",' \
  '  "log-opts": { "max-size": "20m", "max-file": "5" },' \
  '  "live-restore": true' \
  '}' > /etc/docker/daemon.json
systemctl enable docker
systemctl restart docker

echo "==> deploy user"
id deploy > /dev/null 2>&1 || adduser --disabled-password --gecos "Digimart deploy" deploy
# Note: the docker group is root-equivalent. Acceptable on a single-purpose server.
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
touch /home/deploy/.ssh/authorized_keys
if [[ -f /root/.ssh/authorized_keys ]]; then
  cat /root/.ssh/authorized_keys >> /home/deploy/.ssh/authorized_keys
fi
echo "$CI_KEY" >> /home/deploy/.ssh/authorized_keys
sort -u -o /home/deploy/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

echo "==> Firewall: SSH, HTTP, HTTPS (+ HTTP/3)"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

echo "==> Swap (2 GB) so a memory spike never OOM-kills PostgreSQL"
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo 'vm.swappiness=10' > /etc/sysctl.d/99-swappiness.conf
  sysctl -q -p /etc/sysctl.d/99-swappiness.conf
fi

echo "==> /opt/digimart"
install -d -m 750 -o deploy -g deploy /opt/digimart /opt/digimart/bin /opt/digimart/caddy
# Backups are written by the backup container (root) and readable only by root.
install -d -m 700 -o root -g root /opt/digimart/backups

echo
echo "Done. From your own computer, check:  ssh deploy@<server-ip> docker ps"
echo "Then continue with runbook step 4 (lock down SSH)."
