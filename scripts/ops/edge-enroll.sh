#!/usr/bin/env bash
# Zero-touch 1-command edge gateway onboarding (LAN :8883 TLS or Cloudflare WSS :443 /mqtt).
# Usage:
#   ENROLL_URL=https://console.example.com ENROLL_CODE=<code> ./scripts/ops/edge-enroll.sh
#   MQTT_TRANSPORT=websockets MQTT_HOST=console.example.com MQTT_PORT=443 ./scripts/ops/edge-enroll.sh
set -euo pipefail

ENROLL_URL="${ENROLL_URL:?set ENROLL_URL (e.g. https://console.example.com)}"
ENROLL_CODE="${ENROLL_CODE:?set ENROLL_CODE from Console -> Gateways -> Enroll Gateway}"
MQTT_TRANSPORT="${MQTT_TRANSPORT:-websockets}"
MQTT_HOST="${MQTT_HOST:-${ENROLL_URL#https://}}"
MQTT_HOST="${MQTT_HOST#http://}"
MQTT_HOST="${MQTT_HOST%%/*}"
MQTT_PORT="${MQTT_PORT:-$([ "$MQTT_TRANSPORT" = "websockets" ] && echo 443 || echo 8883)}"
MQTT_WS_PATH="${MQTT_WS_PATH:-/mqtt}"
STATE_DIR="${STATE_DIR:-/var/lib/wds-edge}"
IMAGE="${EDGE_IMAGE:-wds-edge-bridge:latest}"

case "$MQTT_TRANSPORT" in
  tcp|websockets) ;;
  *) echo "edge-enroll: invalid MQTT_TRANSPORT=$MQTT_TRANSPORT (expected tcp|websockets)" >&2; exit 2 ;;
esac

mkdir -p "$STATE_DIR"
chmod 700 "$STATE_DIR"

echo "Enrolling edge gateway against $ENROLL_URL (transport=$MQTT_TRANSPORT host=$MQTT_HOST:$MQTT_PORT)..."
docker run -d --name wds-edge-bridge --restart unless-stopped \
  -v "$STATE_DIR:/var/lib/wds-edge" \
  -e "ENROLL_URL=$ENROLL_URL" \
  -e "ENROLL_CODE=$ENROLL_CODE" \
  -e "MQTT_TRANSPORT=$MQTT_TRANSPORT" \
  -e "MQTT_HOST=$MQTT_HOST" \
  -e "MQTT_PORT=$MQTT_PORT" \
  -e "MQTT_WS_PATH=$MQTT_WS_PATH" \
  -e "STATE_DIR=/var/lib/wds-edge" \
  "$IMAGE"

echo "Edge container started. Verify status in Console -> Engineering -> Gateways."
