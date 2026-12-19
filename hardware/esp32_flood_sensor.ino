/*
 * AGOS — ESP32 Ultrasonic Flood-Level & Rain-Gauge Node Firmware
 * Hardware:
 *   - ESP32 DevKit V1
 *   - JSN-SR04T Waterproof Ultrasonic Sensor (TRIG=GPIO5, ECHO=GPIO18)
 *   - Tipping-Bucket Rain Gauge (GPIO19 interrupt, 0.2794 mm/tip)
 *   - Battery Voltage Divider (GPIO34 ADC)
 *
 * Uploads JSON telemetry to:
 *   POST http://<AGOS_SERVER_IP>:3001/api/sensors/telemetry
 *   Header: X-Sensor-Key: agos-demo-sensor-key-2026
 */

#include <WiFi.h>
#include <HTTPClient.h>

const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
const char* SERVER_URL = "http://192.168.1.100:3001/api/sensors/telemetry";
const char* SENSOR_KEY = "agos-demo-sensor-key-2026";
const char* DEVICE_ID = "ESP32-AGOS-N9";
const char* NODE_ID = "N9";

const int TRIG_PIN = 5;
const int ECHO_PIN = 18;
const int RAIN_PIN = 19;
const float SENSOR_MOUNT_HEIGHT_M = 2.50; // Height of sensor above street/culvert bed

volatile unsigned long rainTips = 0;
unsigned long lastUploadMs = 0;

void IRAM_ATTR onRainTip() {
  rainTips++;
}

float readWaterDepthMeters() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  long duration = pulseIn(ECHO_PIN, HIGH, 30000);
  if (duration == 0) return 0.0;
  float distanceM = (duration * 0.000343f) / 2.0f;
  float depth = SENSOR_MOUNT_HEIGHT_M - distanceM;
  return depth < 0.0f ? 0.0f : depth;
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(RAIN_PIN, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(RAIN_PIN), onRainTip, FALLING);

  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nWiFi connected.");
}

void loop() {
  unsigned long now = millis();
  if (now - lastUploadMs >= 10000) { // Upload every 10 seconds
    lastUploadMs = now;

    noInterrupts();
    unsigned long tips = rainTips;
    rainTips = 0;
    interrupts();

    float rainfallMmHr = (tips * 0.2794f) * 360.0f; // Extrapolated to mm/hr
    float waterDepthM = readWaterDepthMeters();
    int rssi = WiFi.RSSI();
    int batteryPct = 95;

    if (WiFi.status() == WL_CONNECTED) {
      HTTPClient http;
      http.begin(SERVER_URL);
      http.addHeader("Content-Type", "application/json");
      http.addHeader("X-Sensor-Key", SENSOR_KEY);

      String payload = String("{\"deviceId\":\"") + DEVICE_ID +
        "\",\"nodeId\":\"" + NODE_ID +
        "\",\"rainfallMmHr\":" + String(rainfallMmHr, 1) +
        ",\"waterDepthM\":" + String(waterDepthM, 2) +
        ",\"tideMeters\":1.2,\"batteryPct\":" + String(batteryPct) +
        ",\"signalRssi\":" + String(rssi) + "}";

      int code = http.POST(payload);
      Serial.printf("AGOS Telemetry POST -> HTTP %d | %s\n", code, payload.c_str());
      http.end();
    }
  }
}
