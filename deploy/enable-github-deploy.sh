#!/usr/bin/env bash
# Lets GitHub's "Deploy to VPS" button update Computer Plus on this server — and do nothing else.
# Run once on the server as root:
#   sudo bash /opt/computerplus/src/deploy/enable-github-deploy.sh <server IP>
# Creates the user computerplus-deploy, whose only possible command is `computerplus-update <commit>`, makes a new
# SSH key for it, and prints the three values to store in the ComputerPlus repository on GitHub
# (Settings → Secrets and variables → Actions): VPS_HOST, VPS_KNOWN_HOSTS and VPS_SSH_KEY.
# Run it again to replace the key (the old one stops working). Karvio's deploy key is not affected.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run as root." >&2; exit 1; }
HOST="${1:-}"
[[ "$HOST" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$|^[a-z0-9.-]+\.[a-z]{2,}$ ]] || { echo "Usage: sudo bash enable-github-deploy.sh <server IP>" >&2; exit 1; }
[ -x /usr/local/sbin/computerplus-update ] || { echo "Set up Computer Plus first (setup-ubuntu.sh)." >&2; exit 1; }

id computerplus-deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash computerplus-deploy
passwd -l computerplus-deploy >/dev/null

# The only thing the key can run: "deploy <full commit id>".
cat > /usr/local/sbin/computerplus-ci-gate <<'GATE'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${SSH_ORIGINAL_COMMAND:-}" =~ ^deploy\ ([0-9a-f]{40})$ ]]; then
  exec sudo -n /usr/local/sbin/computerplus-update "${BASH_REMATCH[1]}"
fi
echo "Only 'deploy <commit>' is allowed here." >&2
exit 1
GATE
chmod 755 /usr/local/sbin/computerplus-ci-gate
echo 'computerplus-deploy ALL=(root) NOPASSWD: /usr/local/sbin/computerplus-update' > /etc/sudoers.d/computerplus-deploy.tmp
chmod 440 /etc/sudoers.d/computerplus-deploy.tmp
visudo -cf /etc/sudoers.d/computerplus-deploy.tmp >/dev/null && mv /etc/sudoers.d/computerplus-deploy.tmp /etc/sudoers.d/computerplus-deploy

install -d -m 700 -o computerplus-deploy -g computerplus-deploy /home/computerplus-deploy/.ssh
# On a restored server (restore-from-backup.sh) the old key is put back, so GitHub's VPS_SSH_KEY keeps working.
if [ -n "${DEPLOY_AUTHORIZED_KEYS:-}" ]; then
  grep -q '^restrict,command="/usr/local/sbin/computerplus-ci-gate" ssh-' "$DEPLOY_AUTHORIZED_KEYS" \
    || { echo "The saved deploy key does not look right; run this script again later to make a new one." >&2; exit 1; }
  install -m 600 -o computerplus-deploy -g computerplus-deploy "$DEPLOY_AUTHORIZED_KEYS" /home/computerplus-deploy/.ssh/authorized_keys
  echo "  GitHub deploy restored with the same key. On GitHub only VPS_HOST changes: $HOST"
  exit 0
fi
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
ssh-keygen -q -t ed25519 -N '' -C "computerplus-deploy@$(hostname)" -f "$TMP/key"
echo "restrict,command=\"/usr/local/sbin/computerplus-ci-gate\" $(cat "$TMP/key.pub")" > /home/computerplus-deploy/.ssh/authorized_keys
chown computerplus-deploy:computerplus-deploy /home/computerplus-deploy/.ssh/authorized_keys
chmod 600 /home/computerplus-deploy/.ssh/authorized_keys

KNOWN=""
for f in /etc/ssh/ssh_host_ed25519_key.pub /etc/ssh/ssh_host_ecdsa_key.pub /etc/ssh/ssh_host_rsa_key.pub; do
  [ -f "$f" ] && KNOWN+="$HOST $(cut -d' ' -f1,2 "$f")"$'\n'
done

cat <<EOF

GitHub deploy is ready. On GitHub open the ComputerPlus repository → Settings → Secrets and variables →
Actions → New repository secret, and add these three (copy each value exactly, nothing else):

── VPS_HOST ─────────────────────────────────────────────
$HOST
── VPS_KNOWN_HOSTS ──────────────────────────────────────
${KNOWN%$'\n'}
── VPS_SSH_KEY (all lines, BEGIN to END) ────────────────
$(cat "$TMP/key")
─────────────────────────────────────────────────────────
This key is not kept on the server. Do not send it to anyone else; if it leaks, run this script again.
EOF
