/**
 * AGOS IoT Flood & Rain-Gauge Sensor Simulator
 * Streams realistic ultrasonic flood depth & tipping-bucket rainfall packets
 * to POST /api/sensors/telemetry for capstone demos without physical hardware.
 *
 * Usage:
 *   npm run sensor:simulate
 *   AGOS_API_URL=http://localhost:3001 AGOS_SENSOR_KEY=agos-demo-sensor-key-2026 npm run sensor:simulate
 */

const API_URL = process.env.AGOS_API_URL || 'http://127.0.0.1:3001';
const SENSOR_KEY = process.env.AGOS_SENSOR_KEY || 'agos-demo-sensor-key-2026';
const INTERVAL_MS = Number(process.env.SENSOR_INTERVAL_MS || 4000);

const SCENARIO_PACKETS = [
  {
    phase: 'Nominal Baseline',
    deviceId: 'ESP32-AGOS-N7',
    nodeId: 'N7',
    rainfallMmHr: 18.5,
    waterDepthM: 0.08,
    tideMeters: 0.7,
    batteryPct: 97,
    signalRssi: -58,
  },
  {
    phase: 'Habagat Advisory',
    deviceId: 'ESP32-AGOS-N9',
    nodeId: 'N9',
    rainfallMmHr: 58.0,
    waterDepthM: 0.38,
    tideMeters: 1.3,
    batteryPct: 95,
    signalRssi: -62,
  },
  {
    phase: 'Typhoon Critical Surge',
    deviceId: 'ESP32-AGOS-N9',
    nodeId: 'N9',
    rainfallMmHr: 104.2,
    waterDepthM: 0.88,
    tideMeters: 1.9,
    batteryPct: 92,
    signalRssi: -66,
  },
  {
    phase: 'Post-Pump Mitigation Receding',
    deviceId: 'ESP32-AGOS-N12',
    nodeId: 'N12',
    rainfallMmHr: 42.0,
    waterDepthM: 0.22,
    tideMeters: 1.1,
    batteryPct: 91,
    signalRssi: -60,
  },
];

let index = 0;

async function sendNextPacket() {
  const packet = SCENARIO_PACKETS[index % SCENARIO_PACKETS.length];
  index += 1;
  try {
    const res = await fetch(`${API_URL}/api/sensors/telemetry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sensor-Key': SENSOR_KEY,
      },
      body: JSON.stringify(packet),
    });
    const data = await res.json();
    if (!res.ok) {
      console.error(`[AGOS Simulator] Error ${res.status}:`, data.error);
      return;
    }
    console.log(
      `[AGOS Simulator] Sent (${packet.phase}) -> ${packet.deviceId} @ ${packet.nodeId} | ` +
        `Rain: ${packet.rainfallMmHr} mm/hr | Depth: ${packet.waterDepthM} m | Status: ${data.reading.status}`
    );
  } catch (err) {
    console.error('[AGOS Simulator] Failed to reach server:', err instanceof Error ? err.message : err);
  }
}

console.log(`AGOS IoT Sensor Simulator -> ${API_URL}/api/sensors/telemetry (every ${INTERVAL_MS}ms)`);
void sendNextPacket();
setInterval(sendNextPacket, INTERVAL_MS);
