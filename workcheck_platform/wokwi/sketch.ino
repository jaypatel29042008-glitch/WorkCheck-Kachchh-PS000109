/*
 * WorkCheck Kachchh (PS000109) — Fast Non-Blocking ESP32 Wokwi Site Sensor Node
 * Hardware (matches diagram.json & libraries.txt):
 *   - ESP32 DevKitC v4
 *   - DHT22 Air Temperature & Humidity -> GPIO 14
 *   - DS18B20 Black-Globe Temperature    -> GPIO 4 (Async non-blocking conversion)
 *   - Dust PM10 Potentiometer (ADC)      -> GPIO 34 (0..500 ug/m3)
 *   - Noise dBA Potentiometer (ADC)      -> GPIO 35 (45..115 dBA)
 *   - Solar / UV LDR Sensor (ADC)        -> GPIO 32 (UV 0..14)
 *   - SSD1306 128x64 I2C OLED            -> SDA GPIO 21, SCL GPIO 22
 *   - Alert Strobe Red LED (220/1k ohm)  -> GPIO 26
 *   - Piezo Alert Buzzer (1.8 kHz)       -> GPIO 27
 *
 * Performance & Reliability Fixes:
 *   1. Uses non-blocking DS18B20 conversion (no 750ms stall inside loop).
 *   2. Reuses WiFiClient / WiFiClientSecure connections (fast HTTP/HTTPS keep-alive).
 *   3. Supports Direct API Key connection (X-API-Key header + configurable endpoint URL).
 *   4. Non-blocking millis() state machine for strobe LED, piezo tone, OLED & Serial commands.
 */

#include <Arduino.h>
#include <Wire.h>
#include <WiFi.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <DHT.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <math.h>

// ---------------------------------------------------------------------------
// Direct API Key & Endpoint Connection (paste from WorkCheck Website Studio)
// ---------------------------------------------------------------------------
const char* WIFI_SSID    = "Wokwi-GUEST";
const char* WIFI_PASS    = "";

// Supports http://host.wokwi.internal:8090/api/v1/telemetry (fastest local)
// or https://YOUR-PUBLIC-TUNNEL-URL/api/v1/telemetry
const char* PLATFORM_URL = "https://YOUR-PUBLIC-TUNNEL-URL/api/v1/telemetry";
const char* DEVICE_KEY   = "demo-device-key";
const char* DEVICE_ID    = "wokwi-node-01";
const char* SITE_ID      = "kandla_port";

// Faster 1000 ms packet cadence + instant 50 ms actuator loop
static const unsigned long TELEMETRY_INTERVAL_MS = 1000;
static const unsigned long SENSOR_SAMPLE_MS      = 250;
static const unsigned long WIFI_RETRY_MS         = 5000;
static const int           HTTP_TIMEOUT_MS       = 2500;

// ---------------------------------------------------------------------------
// Hardware Pins (synchronized with diagram.json)
// ---------------------------------------------------------------------------
#define DHT_PIN        14
#define DHT_TYPE       DHT22
#define DS18B20_PIN    4
#define DUST_POT_PIN   34
#define NOISE_POT_PIN  35
#define UV_LDR_PIN     32
#define LED_ALERT_PIN  26
#define BUZZER_PIN     27
#define OLED_WIDTH     128
#define OLED_HEIGHT    64
#define OLED_ADDR      0x3C

DHT dht(DHT_PIN, DHT_TYPE);
OneWire oneWire(DS18B20_PIN);
DallasTemperature ds18b20(&oneWire);
Adafruit_SSD1306 display(OLED_WIDTH, OLED_HEIGHT, &Wire, -1);

// Persistent network clients (eliminates repeated TLS/TCP setup lag)
WiFiClient       plainClient;
WiFiClientSecure secureClient;
HTTPClient       http;
bool             hasOled = false;

// Sensor state with last-good hold
float locTemp  = 34.5f;
float locRh    = 46.0f;
float locGlobe = 45.0f;
float locPm10  = 115.0f;
float locUv    = 8.5f;
float locNoise = 78.0f;

// Remote control state received cleanly in HTTP POST reply
bool  remoteOn     = false;
long  remoteRev    = 0;
float remTemp      = 34.0f;
float remRh        = 45.0f;
float remGlobe     = 44.0f;
float remPm10      = 90.0f;
float remUv        = 9.0f;
float remNoise     = 78.0f;

// Actuator / Telemetry status
String currentLamp   = "ORANGE";
float  currentWbgt   = 30.2f;
int    currentWork   = 50;
bool   apiConnected  = false;
long   lastPingMs    = -1;
int    lastHttpCode  = 0;

// Non-blocking timers
unsigned long lastSensorMs    = 0;
unsigned long lastTelemetryMs = 0;
unsigned long lastWifiAttempt = 0;
unsigned long lastStrobeMs    = 0;
bool          strobeHigh      = false;
bool          buzzerActive    = false;

// ---------------------------------------------------------------------------
// Lightweight JSON key extractor (zero dynamic ArduinoJson memory issues)
// ---------------------------------------------------------------------------
bool jsonFindValueStart(const String& body, const char* key, int& outIdx) {
  String needle = String("\"") + key + "\"";
  int pos = body.indexOf(needle);
  if (pos < 0) return false;
  int colon = body.indexOf(':', pos + needle.length());
  if (colon < 0) return false;
  int i = colon + 1;
  while (i < (int)body.length() && (body[i] == ' ' || body[i] == '\t')) i++;
  outIdx = i;
  return i < (int)body.length();
}

long jsonLong(const String& body, const char* key, long fallback) {
  int i = 0;
  if (!jsonFindValueStart(body, key, i)) return fallback;
  int end = i;
  while (end < (int)body.length() && (isDigit(body[end]) || body[end] == '-')) end++;
  if (end == i) return fallback;
  return body.substring(i, end).toInt();
}

float jsonFloat(const String& body, const char* key, float fallback) {
  int i = 0;
  if (!jsonFindValueStart(body, key, i)) return fallback;
  int end = i;
  while (end < (int)body.length() && (isDigit(body[end]) || body[end] == '-' || body[end] == '.')) end++;
  if (end == i) return fallback;
  return body.substring(i, end).toFloat();
}

String jsonString(const String& body, const char* key, const String& fallback) {
  int i = 0;
  if (!jsonFindValueStart(body, key, i)) return fallback;
  if (body[i] != '"') return fallback;
  int end = body.indexOf('"', i + 1);
  if (end < 0) return fallback;
  return body.substring(i + 1, end);
}

// ---------------------------------------------------------------------------
// ISO 7243-aligned WBGT + Heat Rule Math (matches backend app/main.py)
// ---------------------------------------------------------------------------
float satVapor(float t) {
  return 6.106f * expf((17.27f * t) / (237.3f + t));
}

float psychroWetBulb(float ta, float rh) {
  float safeRh = fmaxf(rh, 1.0f);
  float g = logf(safeRh / 100.0f) + (17.27f * ta) / (237.3f + ta);
  float td = (237.3f * g) / (17.27f - g);
  float ed = satVapor(td);
  float lo = td, hi = ta;
  for (int i = 0; i < 28; i++) {
    float mid = 0.5f * (lo + hi);
    float ew = satVapor(mid);
    if (1556.0f * ed - 1.484f * ed * mid - 1556.0f * ew + 1.484f * ew * mid + 1010.0f * (ta - mid) > 0.0f) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5f * (lo + hi);
}

float naturalWetBulb(float ta, float rh, float tg) {
  float tp = psychroWetBulb(ta, rh);
  if (tg - ta >= 4.0f) return tp + 0.25f * (tg - ta) - 0.1f;
  return ta - 0.96f * (ta - tp);
}

float computeWbgtSun(float ta, float rh, float tg) {
  return 0.7f * naturalWetBulb(ta, rh, tg) + 0.2f * tg + 0.1f * ta;
}

int allowedWorkPctHeavy(float wbgt) {
  if (wbgt <= 27.5f) return 100;
  if (wbgt <= 29.0f) return 75;
  if (wbgt <= 30.5f) return 50;
  if (wbgt <= 32.0f) return 25;
  return 0;
}

String lampForPct(int pct) {
  switch (pct) {
    case 100: return "GREEN";
    case 75:  return "YELLOW";
    case 50:  return "ORANGE";
    case 25:  return "RED";
    default:  return "RED_FLASH";
  }
}

// ---------------------------------------------------------------------------
// Fast Non-Blocking Sensor Sampling
// ---------------------------------------------------------------------------
void readSensorsFast() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  if (!isnan(t) && t > -10.0f && t < 75.0f) locTemp = t;
  if (!isnan(h) && h >= 0.0f && h <= 100.0f) locRh = h;

  if (ds18b20.isConversionComplete()) {
    float g = ds18b20.getTempCByIndex(0);
    if (g != DEVICE_DISCONNECTED_C && g > -20.0f && g < 115.0f) {
      locGlobe = g;
    }
    ds18b20.requestTemperatures();
  }

  int dustAdc  = analogRead(DUST_POT_PIN);
  int noiseAdc = analogRead(NOISE_POT_PIN);
  int uvAdc    = analogRead(UV_LDR_PIN);

  locPm10  = (dustAdc / 4095.0f) * 500.0f;
  locNoise = 45.0f + (noiseAdc / 4095.0f) * 70.0f;
  locUv    = (uvAdc / 4095.0f) * 14.0f;
}

// ---------------------------------------------------------------------------
// Non-Blocking Actuator Manager (LED strobe + Piezo Tone + OLED HUD)
// ---------------------------------------------------------------------------
void updateActuatorsNonBlocking(bool highDust, bool highUv, bool highNoise) {
  unsigned long nowMs = millis();

  if (currentLamp == "RED_FLASH") {
    if (nowMs - lastStrobeMs >= 160) {
      lastStrobeMs = nowMs;
      strobeHigh = !strobeHigh;
      digitalWrite(LED_ALERT_PIN, strobeHigh ? HIGH : LOW);
    }
    if (!buzzerActive) {
      tone(BUZZER_PIN, 1800);
      buzzerActive = true;
    }
  } else if (currentLamp == "RED") {
    digitalWrite(LED_ALERT_PIN, HIGH);
    if (highNoise && !buzzerActive) {
      tone(BUZZER_PIN, 1400);
      buzzerActive = true;
    } else if (!highNoise && buzzerActive) {
      noTone(BUZZER_PIN);
      buzzerActive = false;
    }
  } else if (currentLamp == "ORANGE" || highDust || highNoise) {
    if (nowMs - lastStrobeMs >= 450) {
      lastStrobeMs = nowMs;
      strobeHigh = !strobeHigh;
      digitalWrite(LED_ALERT_PIN, strobeHigh ? HIGH : LOW);
    }
    if (buzzerActive) {
      noTone(BUZZER_PIN);
      buzzerActive = false;
    }
  } else {
    digitalWrite(LED_ALERT_PIN, LOW);
    if (buzzerActive) {
      noTone(BUZZER_PIN);
      buzzerActive = false;
    }
  }

  (void)highUv;
}

void drawOledHud(float ta, float rh, float tg, float pm10, float uv, float noise) {
  if (!hasOled) return;
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  display.setCursor(0, 0);
  display.print(F("WORKCHECK "));
  display.print(remoteOn ? F("[REM] ") : F("[LOC] "));
  display.print(apiConnected ? F("API") : F("OFF"));

  display.setCursor(0, 13);
  display.print(F("WBGT:"));
  display.print(currentWbgt, 1);
  display.print(F("C  W:"));
  display.print(currentWork);
  display.print(F("%"));

  display.setCursor(0, 26);
  display.print(F("LAMP: "));
  display.print(currentLamp);

  display.setCursor(0, 39);
  display.print(F("T:"));
  display.print(ta, 1);
  display.print(F(" H:"));
  display.print((int)roundf(rh));
  display.print(F("% G:"));
  display.print(tg, 1);

  display.setCursor(0, 52);
  display.print(F("PM:"));
  display.print((int)roundf(pm10));
  display.print(F(" UV:"));
  display.print(uv, 1);
  display.print(F(" N:"));
  display.print((int)roundf(noise));

  display.display();
}

// ---------------------------------------------------------------------------
// Direct API Key Telemetry POST (fast persistent client, zero stalling)
// ---------------------------------------------------------------------------
void ensureWifiNonBlocking() {
  if (WiFi.status() == WL_CONNECTED) return;
  unsigned long nowMs = millis();
  if (nowMs - lastWifiAttempt < WIFI_RETRY_MS) return;
  lastWifiAttempt = nowMs;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS, 6);
}

void sendTelemetryPacket(float ta, float rh, float tg, float pm10, float pm25, float uv, float noise) {
  String url(PLATFORM_URL);
  if (url.indexOf("YOUR-PUBLIC-TUNNEL-URL") >= 0) {
    apiConnected = false;
    return;
  }
  if (WiFi.status() != WL_CONNECTED) {
    apiConnected = false;
    return;
  }

  unsigned long t0 = millis();
  bool started = false;
  if (url.startsWith("https://")) {
    started = http.begin(secureClient, url);
  } else {
    started = http.begin(plainClient, url);
  }
  if (!started) {
    apiConnected = false;
    return;
  }

  http.setReuse(true);
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-API-Key", DEVICE_KEY);

  String json = "{";
  json += "\"device_id\":\"" + String(DEVICE_ID) + "\",";
  json += "\"site_id\":\"" + String(SITE_ID) + "\",";
  json += "\"source\":\"wokwi_simulated\",";
  json += "\"ambient_temp_c\":" + String(ta, 1) + ",";
  json += "\"relative_humidity_pct\":" + String(rh, 1) + ",";
  json += "\"globe_temp_c\":" + String(tg, 1) + ",";
  json += "\"pm10_0_ug_m3\":" + String(pm10, 1) + ",";
  json += "\"pm2_5_ug_m3\":" + String(pm25, 1) + ",";
  json += "\"uv_index\":" + String(uv, 1) + ",";
  json += "\"noise_dba\":" + String(noise, 1) + ",";
  json += "\"remote_rev\":" + String(remoteOn ? remoteRev : 0);
  json += "}";

  int code = http.POST(json);
  lastHttpCode = code;
  lastPingMs = (long)(millis() - t0);

  if (code >= 200 && code < 300) {
    apiConnected = true;
    String reply = http.getString();
    long rOn  = jsonLong(reply, "r_on", remoteOn ? 1 : 0);
    long rRev = jsonLong(reply, "r_rev", remoteRev);
    remoteOn  = (rOn == 1);
    remoteRev = rRev;
    if (remoteOn) {
      remTemp  = jsonFloat(reply, "r_temp", remTemp);
      remRh    = jsonFloat(reply, "r_rh", remRh);
      remGlobe = jsonFloat(reply, "r_globe", remGlobe);
      remPm10  = jsonFloat(reply, "r_pm10", remPm10);
      remUv    = jsonFloat(reply, "r_uv", remUv);
      remNoise = jsonFloat(reply, "r_noise", remNoise);
    }
    String srvLamp = jsonString(reply, "lamp", currentLamp);
    if (srvLamp.length() > 0) currentLamp = srvLamp;
    currentWbgt = jsonFloat(reply, "wbgt_c", currentWbgt);
    currentWork = allowedWorkPctHeavy(currentWbgt);

    Serial.printf("[API OK %ldms HTTP %d] WBGT=%.1fC LAMP=%s REM=%d rev=%ld\n",
                  lastPingMs, code, currentWbgt, currentLamp.c_str(), remoteOn ? 1 : 0, remoteRev);
  } else {
    apiConnected = false;
    Serial.printf("[API ERR HTTP %d] Check Endpoint URL / X-API-Key\n", code);
  }
  http.end();
}

// ---------------------------------------------------------------------------
// Arduino Setup & Main Loop
// ---------------------------------------------------------------------------
void setup() {
  Serial.begin(115200);
  pinMode(LED_ALERT_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(LED_ALERT_PIN, LOW);

  Wire.begin(21, 22);
  hasOled = display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR);
  if (hasOled) {
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 16);
    display.println(F("WorkCheck ESP32"));
    display.println(F("Init sensors..."));
    display.display();
  }

  dht.begin();
  ds18b20.begin();
  ds18b20.setWaitForConversion(false);
  ds18b20.requestTemperatures();

  secureClient.setInsecure();  // Embedded prototype endpoint
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS, 6);

  Serial.println(F("WorkCheck ESP32 Node Ready (Non-blocking Direct API Mode)"));
}

void loop() {
  unsigned long nowMs = millis();
  ensureWifiNonBlocking();

  if (nowMs - lastSensorMs >= SENSOR_SAMPLE_MS) {
    lastSensorMs = nowMs;
    readSensorsFast();
  }

  float ta    = remoteOn ? remTemp  : locTemp;
  float rh    = remoteOn ? remRh    : locRh;
  float tg    = remoteOn ? remGlobe : locGlobe;
  float pm10  = remoteOn ? remPm10  : locPm10;
  float pm25  = pm10 * 0.42f;
  float uv    = remoteOn ? remUv    : locUv;
  float noise = remoteOn ? remNoise : locNoise;

  currentWbgt = computeWbgtSun(ta, rh, tg);
  currentWork = allowedWorkPctHeavy(currentWbgt);
  if (!apiConnected) {
    currentLamp = lampForPct(currentWork);
  }

  updateActuatorsNonBlocking(pm10 > 100.0f, uv >= 8.0f, noise >= 85.0f);

  if (nowMs - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
    lastTelemetryMs = nowMs;
    drawOledHud(ta, rh, tg, pm10, uv, noise);
    sendTelemetryPacket(ta, rh, tg, pm10, pm25, uv, noise);
  }

  delay(20);  // Yield cleanly to RTOS without stalling PWM/strobe/WiFi
}
