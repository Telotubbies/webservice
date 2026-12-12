# Real PLC & Factory Simulator Setup (`edge-bridge`)

Connect real industrial protocol simulators to `edge-bridge` to validate **Modbus TCP**, **OPC-UA**, and **Siemens S7** end-to-end (both on factory LAN `:8883` and remotely through Cloudflare Tunnel `WSS :443 /mqtt`).

## 1. OpenPLC Runtime (Real IEC 61131-3 SoftPLC — Modbus TCP)

- **Install:** [OpenPLC Runtime](https://autonomylogic.com/) (Docker or Windows native) — exposes Modbus TCP on port `502`.
- **Example Ladder / ST registers:**
  - Holding register `0` (`40001`): Conveyor speed setpoint (`0–100`)
  - Input register `0` (`30001`): Crusher bearing temperature (`°C × 10`)
  - Coil `0` (`00001`): Line Start / Stop command
- **Connect in Console:** `Engineering → Data Sources → + Add Source` → **Modbus TCP** (`host: <openplc-ip>`, `port: 502`, `unit_id: 1`) → run **Test PLC** (`edge-bridge` `test_source` op) → map tags in `Setup → Tags`.

## 2. Prosys OPC UA Simulation Server / CODESYS Control Win (OPC-UA)

- **Install:** [Prosys OPC UA Simulation Server](https://prosysopc.com/products/opc-ua-simulation-server/) (free, Windows/Linux) or **CODESYS Control Win** (IEC 61131-3 SoftPLC with built-in OPC-UA server).
- **Endpoint:** `opc.tcp://<host>:53530/OPCUA/SimulationServer` (Prosys default) or `opc.tcp://<host>:4840` (CODESYS).
- **Connect in Console:** `Engineering → Data Sources → + Add Source` → **OPC-UA** → use the built-in **OPC-UA Node Browser** to pick live nodes (`Counter1`, `Sinusoid1`, `Sawtooth1`, or PLC GVL tags) and bind them to UNS tags.

## 3. Factory I/O (3D Conveyor / Sorting Line)

- Set Factory I/O Driver to **Modbus TCP/IP Server** (port `502`, bind LAN IP or `host.docker.internal`).
- Map Factory I/O sensors/actuators to `edge-bridge/tags.yaml` or via Console Data Sources.

## 4. Connecting `edge-bridge` Over LAN vs Cloudflare Tunnel

| Deployment | `MQTT_TRANSPORT` | `MQTT_HOST` | `MQTT_PORT` | `MQTT_WS_PATH` | Notes |
|---|---|---|---|---|---|
| **Same Factory LAN** | `tcp` *(default)* | `<pc-lan-ip>` | `8883` | — | Direct TLS 1.2+ with `MQTT_CA_FILE=ca.crt` |
| **Remote via Cloudflare Tunnel** | `websockets` | `console.<domain>` | `443` | `/mqtt` | Uses system CAs (public HTTPS/WSS); no router port forwarding needed; Mosquitto dynsec enforces per-edge auth |
