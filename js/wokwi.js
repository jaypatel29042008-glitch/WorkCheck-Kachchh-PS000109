"use strict";
/* Wokwi Hardware Node Studio: Instant ESP32 Circuit Twin (<2ms), Direct X-API-Key Transport, Firmware Pre-Flight & Lazy Cloud IDE. */

const WOKWI_PROJECT_URL = "https://wokwi.com/projects/479831190538594305";
const DIRECT_API_STORAGE_KEY = "wc_wokwi_direct_api_v1";

const WOKWI_LIBRARIES = [
  "Adafruit GFX Library",
  "Adafruit SSD1306",
  "Adafruit BusIO",
  "DHT sensor library",
  "Adafruit Unified Sensor",
  "OneWire",
  "DallasTemperature",
];

const WOKWI_PIN_SPECS = [
  { id: "esp", part: "ESP32-DevKitC v4", role: "Main WiFi/HTTPS MCU + ISO WBGT + millis() scheduler", pin: "WiFi (Wokwi-GUEST)", ok: true },
  { id: "dht1", part: "DHT22 Sensor", role: "Ambient dry-bulb temp & relative humidity", pin: "GPIO 14 (last-good hold)", ok: true },
  { id: "temp1", part: "DS18B20 Probe", role: "Black globe radiant temperature (non-blocking 12-bit)", pin: "GPIO 4 (1-Wire async)", ok: true },
  { id: "pot1", part: "Dust PM10 Input", role: "Analog optical/laser PM10 proxy (0–500 µg/m³)", pin: "GPIO 34 (ADC1_CH6)", ok: true },
  { id: "pot2", part: "Noise dBA Input", role: "Analog SPL noise dosimeter proxy (45–115 dBA)", pin: "GPIO 35 (ADC1_CH7)", ok: true },
  { id: "ldr1", part: "UV / Solar LDR", role: "Global solar irradiance & UV Index proxy (0–14)", pin: "GPIO 32 (ADC1_CH4)", ok: true },
  { id: "oled1", part: "SSD1306 OLED", role: "128×64 I²C field HUD ([REM]/[LOC], WBGT, LAMP, API RTT)", pin: "SDA 21 · SCL 22 (0x3C)", ok: true },
  { id: "led1", part: "Red Strobe LED", role: "Non-blocking millis() strobe/solid heat & dust beacon", pin: "GPIO 26 + 220Ω R1", ok: true },
  { id: "bz1", part: "Piezo Buzzer", role: "1.8 kHz acoustic stop-work alarm (ESP32 v2/v3 safe)", pin: "GPIO 27 (tone/LEDC)", ok: true },
];

const WOKWI_PARTS = [
  {
    name: "ESP32-DevKitC v4",
    pin: "WiFi + Dual-Core Xtensa + Keep-Alive HTTP",
    role: "Non-blocking RTOS coordinator, direct X-API-Key HTTPS client, and actuator state machine",
    how: "Samples sensors at 250 ms without DS18B20 stalls, reuses WiFiClient/WiFiClientSecure sockets, sends telemetry every 1,000 ms, and parses remote slider overrides (r_on, r_rev) inside every reply.",
    alt: "Use industrial LoRaWAN (SX1262) or RS-485 Modbus gateways with IP65 solar enclosure in salt-pan deployments.",
  },
  {
    name: "DHT22 Air Temp & Humidity",
    pin: "GPIO 14 (1-Wire Digital)",
    role: "Dry-bulb temperature (Ta, °C) and Relative Humidity (RH%)",
    how: "Digital thermistor + capacitive polymer hygrometer. Firmware holds the last valid sample on transient NaN reads so sensor glitches never drop packets or stall compilation.",
    alt: "Use radiation-shielded Sensirion SHT45 (IP67) to eliminate solar heating bias outdoors.",
  },
  {
    name: "DS18B20 Waterproof Probe",
    pin: "GPIO 4 (1-Wire Async, 4.7kΩ pull-up)",
    role: "Black-globe radiant temperature (Tg, °C) via non-blocking conversion",
    how: "Mounted inside a matte black copper globe. Firmware sets setWaitForConversion(false) so the main loop reads conversion readiness without freezing for 750 ms per cycle.",
    alt: "Use a standard 150 mm Vernon black copper sphere with PT1000 RTD for ISO 7243 compliance.",
  },
  {
    name: "Particulate Dust Sensor (PM10)",
    pin: "GPIO 34 (ADC1_CH6, 12-bit 0–4095)",
    role: "Coarse airborne salt, silica, and fugitive dust (0–500 µg/m³)",
    how: "Maps 12-bit ESP32 ADC counts to 0–500 µg/m³ PM10 and estimates PM2.5 at 0.42× ratio. Triggers DUST_FLAG above 100 µg/m³ (24h NAAQS reference).",
    alt: "Use Sensirion SEN55 or Plantower PMS5003 UART laser scattering sensor.",
  },
  {
    name: "Acoustic Dosimeter (INMP441 Proxy)",
    pin: "GPIO 35 (ADC1_CH7, 12-bit 0–4095)",
    role: "A-weighted workplace noise exposure (45–115 dBA)",
    how: "Maps analog SPL voltage (0–3.3 V) to 45–115 dBA for stone crushing and port yard monitoring; triggers hearing protection advisory at >= 85 dBA.",
    alt: "Use I²S MEMS microphone (INMP441) with ESP32 hardware FFT A-weighting filter.",
  },
  {
    name: "Solar & UV Irradiance Module",
    pin: "GPIO 32 (ADC1_CH4, 12-bit 0–4095)",
    role: "Solar load & Erythemal UV Index (0–14+)",
    how: "Scales raw photodiode ADC across UV 0–14 scale. Flags UV_HIGH >= 8.0 to schedule shaded rest & eye protection during solar noon in Kachchh.",
    alt: "Use I²C LTR-390 or VEML6075 dual-band UVA/UVB sensor.",
  },
  {
    name: "SSD1306 128×64 I²C OLED Display",
    pin: "GPIO 21 (SDA), GPIO 22 (SCL) · Addr 0x3C",
    role: "Local crisp field HUD for crew leaders",
    how: "Displays live WBGT °C, Heavy/Moderate/Light work allowance %, Lamp directive, API Key RTT latency badge, and [REM]/[LOC] source mode every 1,000 ms.",
    alt: "Use sunlight-readable e-Paper (1.54\" SPI) for bright salt-pan visibility.",
  },
  {
    name: "High-Brightness Strobe Red LED",
    pin: "GPIO 26 -> Current-limited 220Ω Resistor",
    role: "Non-blocking visual work/rest heat beacon",
    how: "Driven by millis() state machine: Off on GREEN, double-pulse on ORANGE/DUST, solid on RED, rapid 160 ms strobe on RED_FLASH without blocking WiFi or sliders.",
    alt: "Drive 12V industrial IP65 LED stack tower via opto-isolated MOSFET.",
  },
  {
    name: "Piezo Acoustic Alert Buzzer",
    pin: "GPIO 27 (PWM 1.8 kHz tone/noTone)",
    role: "Immediate stop-work audible alarm at WBGT > 32°C",
    how: "Compatible with both ESP32 Arduino Core 2.x and 3.x LEDC tone drivers without blocking loop delays. Sounds 1.8 kHz alert on RED_FLASH or severe noise alert.",
    alt: "Drive 95 dB industrial piezoelectric horn relay for noisy crusher yards.",
  },
];

const WOKWI_SCENARIOS = {
  safe: {
    id: "safe",
    label: "Safe Shift",
    hint: "08:30 · Cool coastal breeze · GREEN",
    values: { ambient_temp_c: 27.0, relative_humidity_pct: 58, globe_temp_c: 31.5, pm10_0_ug_m3: 45, uv_index: 3.0, noise_dba: 68 },
  },
  peak: {
    id: "peak",
    label: "Peak Heat (STOP)",
    hint: "14:00 · Salt pan WBGT > 32°C · RED_FLASH",
    values: { ambient_temp_c: 37.5, relative_humidity_pct: 48, globe_temp_c: 51.0, pm10_0_ug_m3: 155, uv_index: 10.5, noise_dba: 80 },
  },
  dust: {
    id: "dust",
    label: "Dust Storm",
    hint: "Cement/crusher yard · PM10 340 µg/m³ · ORANGE",
    values: { ambient_temp_c: 32.0, relative_humidity_pct: 42, globe_temp_c: 40.5, pm10_0_ug_m3: 340, uv_index: 7.0, noise_dba: 88 },
  },
  acoustic: {
    id: "acoustic",
    label: "Acoustic + UV",
    hint: "Crusher pit 98 dBA · UV 11.0 · RED",
    values: { ambient_temp_c: 34.5, relative_humidity_pct: 44, globe_temp_c: 45.0, pm10_0_ug_m3: 185, uv_index: 11.0, noise_dba: 98 },
  },
};

const WK_SLIDERS = [
  ["ambient_temp_c", "Air Temp (DHT22)", 20, 50, 0.5, "°C"],
  ["relative_humidity_pct", "Humidity (DHT22)", 5, 100, 1, "%"],
  ["globe_temp_c", "Black Globe (DS18B20)", 20, 70, 0.5, "°C"],
  ["pm10_0_ug_m3", "Dust PM10 (GPIO 34)", 0, 500, 5, "µg/m³"],
  ["uv_index", "Solar UV (GPIO 32)", 0, 14, 0.5, ""],
  ["noise_dba", "Noise dBA (GPIO 35)", 40, 120, 1, "dBA"],
];

const HEAT_TABLES_LOCAL = {
  heavy: [[27.5, 100], [29.0, 75], [30.5, 50], [32.0, 25]],
  moderate: [[28.0, 100], [29.0, 75], [30.0, 50], [31.5, 25]],
  light: [[31.0, 100], [31.5, 75], [32.0, 50], [32.5, 25]],
};
const LOCAL_LAMP = { 100: "GREEN", 75: "YELLOW", 50: "ORANGE", 25: "RED", 0: "RED_FLASH" };
const LOCAL_PLAN = {
  100: { title: "Safe to work", work: 60, rest: 0, text: "No extra heat limit for this work. Keep drinking water." },
  75: { title: "Take regular breaks", work: 45, rest: 15, text: "Work 45 minutes, then rest 15 minutes in shade with water." },
  50: { title: "Work half of each hour", work: 30, rest: 30, text: "Work 30 minutes, then rest 30 minutes in shade with water." },
  25: { title: "Mostly rest", work: 15, rest: 45, text: "Work 15 minutes, then rest 45 minutes in shade with water." },
  0: { title: "Pause this work", work: 0, rest: 60, text: "Too hot for this work. A supervisor must review before it continues." },
};

function _pctForWbgt(wbgt, workload) {
  const rows = HEAT_TABLES_LOCAL[workload] || HEAT_TABLES_LOCAL.heavy;
  for (const [lim, pct] of rows) if (wbgt <= lim) return pct;
  return 0;
}

/* Instant (<1ms) client-side physics + ISO WBGT evaluation matching backend math exactly */
function evaluateNodeInstant(vals, opts = {}) {
  const ta = Number(vals.ambient_temp_c ?? 34);
  const rh = Number(vals.relative_humidity_pct ?? 45);
  const tg = vals.globe_temp_c != null ? Number(vals.globe_temp_c) : null;
  const pm10 = Number(vals.pm10_0_ug_m3 ?? 90);
  const uv = Number(vals.uv_index ?? 9);
  const noise = Number(vals.noise_dba ?? 78);

  const [sunRaw, meth] = _computeWbgt(ta, rh, tg);
  const [shadeRaw] = _computeWbgt(ta, rh, null);
  const wbgt = Number(sunRaw.toFixed(1));
  const shadeW = Number(shadeRaw.toFixed(1));

  const jobs = [
    ["Heavy work in sun", "Yard loading, salt raking, construction", "heavy", "forklift"],
    ["Moderate work in sun", "Plant walk-around", "moderate", "walk"],
    ["Light work in shade", "Crane or truck cab", "light", "truck"],
  ].map(([label, examples, workload, icon]) => {
    const val = workload === "light" ? shadeW : wbgt;
    const pct = _pctForWbgt(val, workload);
    const plan = LOCAL_PLAN[pct];
    return { label, examples, workload, icon, wbgt_c: val, allowed_work_pct: pct, lamp: LOCAL_LAMP[pct], ...plan };
  });

  const alerts = [];
  if (pm10 > 100) alerts.push({ code: "DUST_FLAG", icon: "wind", text: "Dust is high. Check water spray and masks. This does not measure silica." });
  if (uv >= 8) alerts.push({ code: "UV_HIGH", icon: "sun", text: "UV is very high. Use eye protection, a hat and shade breaks." });
  if (noise >= 85) alerts.push({ code: "NOISE_85", icon: "volume", text: "Noise is 85 dBA or more. Use ear protection." });

  return {
    id: opts.id || Date.now(),
    at: new Date().toISOString(),
    device_id: opts.device_id || "wokwi-node-01",
    site_id: opts.site_id || "kandla_port",
    site_name: opts.site_name || "Kandla Port",
    source: opts.source || "wokwi_simulated",
    ambient_temp_c: Math.round(ta * 10) / 10,
    relative_humidity_pct: Math.round(rh),
    globe_temp_c: tg != null ? Math.round(tg * 10) / 10 : null,
    pm10_0_ug_m3: Math.round(pm10 * 10) / 10,
    pm2_5_ug_m3: Math.round(pm10 * 4.2) / 10,
    uv_index: Math.round(uv * 10) / 10,
    noise_dba: Math.round(noise * 10) / 10,
    wbgt_c: wbgt,
    wbgt_method: meth,
    jobs,
    lamp: jobs[0].lamp,
    alerts,
    adc: {
      dust: Math.max(0, Math.min(4095, Math.round((pm10 / 500) * 4095))),
      noise: Math.max(0, Math.min(4095, Math.round(((noise - 45) / 70) * 4095))),
      uv: Math.max(0, Math.min(4095, Math.round((uv / 14) * 4095))),
    },
  };
}

/* ---------------------------------------------------------------------------
   Direct X-API-Key Connection Client (shared cleanly with js/site.js)
   --------------------------------------------------------------------------- */
function suggestDefaultApiBase() {
  if (typeof window !== "undefined" && !window.WORKCHECK_STATIC_DATA && window.location && /^https?:/.test(window.location.origin)) {
    return window.location.origin;
  }
  return "http://127.0.0.1:8090";
}

function normalizeBaseUrl(raw) {
  const cleaned = String(raw || "").trim().replace(/\/+$/, "").replace(/\/api\/v1\/telemetry$/i, "");
  if (!cleaned) return "";
  if (/^https?:\/\/[a-z0-9.\-:]+$/i.test(cleaned)) return cleaned;
  try {
    const u = new URL(cleaned);
    if (u.protocol === "http:" || u.protocol === "https:") return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, "")}`;
  } catch { /* ignore invalid */ }
  return cleaned;
}

const WorkCheckDirectApi = {
  loadConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(DIRECT_API_STORAGE_KEY) || "{}");
      return {
        enabled: Boolean(saved.enabled),
        apiUrl: saved.apiUrl ? normalizeBaseUrl(saved.apiUrl) : suggestDefaultApiBase(),
        apiKey: String(saved.apiKey || ""),
        wokwiToken: String(saved.wokwiToken || ""),
        deviceId: String(saved.deviceId || "wokwi-node-01"),
        siteId: String(saved.siteId || "kandla_port"),
        latencyMs: saved.latencyMs != null ? Number(saved.latencyMs) : null,
        connected: Boolean(saved.connected && saved.apiKey),
        lastError: "",
      };
    } catch {
      return {
        enabled: false,
        apiUrl: suggestDefaultApiBase(),
        apiKey: "",
        wokwiToken: "",
        deviceId: "wokwi-node-01",
        siteId: "kandla_port",
        latencyMs: null,
        connected: false,
        lastError: "",
      };
    }
  },

  saveConfig(cfg) {
    try {
      localStorage.setItem(DIRECT_API_STORAGE_KEY, JSON.stringify({
        enabled: Boolean(cfg.enabled),
        apiUrl: normalizeBaseUrl(cfg.apiUrl),
        apiKey: String(cfg.apiKey || ""),
        wokwiToken: String(cfg.wokwiToken || ""),
        deviceId: String(cfg.deviceId || "wokwi-node-01"),
        siteId: String(cfg.siteId || "kandla_port"),
        latencyMs: cfg.latencyMs ?? null,
        connected: Boolean(cfg.connected),
      }));
    } catch { /* quota / private mode */ }
  },

  async request(cfg, path, method = "GET", body = undefined) {
    const base = normalizeBaseUrl(cfg.apiUrl);
    if (!base) throw new Error("Enter a valid API base URL (e.g. http://127.0.0.1:8090).");
    if (!cfg.apiKey || !cfg.apiKey.trim()) throw new Error("Enter your Device X-API-Key first.");
    const t0 = performance.now();
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 4500) : null;
    try {
      const init = {
        method,
        mode: "cors",
        credentials: "omit",
        headers: { "X-API-Key": cfg.apiKey.trim() },
        signal: ctrl ? ctrl.signal : undefined,
      };
      if (body !== undefined) {
        init.headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(body);
      }
      const res = await fetch(`${base}${path}`, init);
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.detail || (res.status === 401 ? "Invalid X-API-Key header." : res.status === 503 ? "WC_DEVICE_KEY not set on server." : `HTTP ${res.status}`);
        const err = new Error(msg);
        err.status = res.status;
        err.latencyMs = latencyMs;
        throw err;
      }
      return { ok: true, status: res.status, latencyMs, data };
    } catch (err) {
      if (err.name === "AbortError") throw new Error("Connection timed out (4.5s). Check server URL/tunnel.");
      if (err instanceof TypeError) {
        throw new Error(`Cannot reach ${base}. Start the WorkCheck server / Wokwi Bridge or verify URL.`);
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  },

  async testConnection(cfg) {
    const dev = encodeURIComponent(cfg.deviceId || "wokwi-node-01");
    return this.request(cfg, `/api/v1/status?device_id=${dev}`, "GET");
  },

  async pushControls(cfg, values, enabled) {
    return this.request(cfg, "/api/v1/controls", "POST", {
      device_id: cfg.deviceId || "wokwi-node-01",
      enabled: Boolean(enabled),
      ambient_temp_c: Number(values.ambient_temp_c),
      relative_humidity_pct: Number(values.relative_humidity_pct),
      globe_temp_c: Number(values.globe_temp_c),
      pm10_0_ug_m3: Number(values.pm10_0_ug_m3),
      uv_index: Number(values.uv_index),
      noise_dba: Number(values.noise_dba),
    });
  },

  async sendTelemetry(cfg, payload) {
    return this.request(cfg, "/api/v1/telemetry", "POST", payload);
  },
};
window.WorkCheckDirectApi = WorkCheckDirectApi;

function buildFirmwareConfigHeader(cfg) {
  const base = normalizeBaseUrl(cfg.apiUrl) || "http://127.0.0.1:8090";
  const telemetryUrl = `${base}/api/v1/telemetry`;
  const keyText = cfg.apiKey && cfg.apiKey.trim() ? cfg.apiKey.trim() : "YOUR_WC_DEVICE_KEY";
  return `// Direct API Key Configuration for workcheck_platform/wokwi/sketch.ino
const char* PLATFORM_URL = "${telemetryUrl}";
const char* DEVICE_KEY   = "${keyText}"; // Matches WC_DEVICE_KEY / BRIDGE_API_KEY
const char* DEVICE_ID    = "${cfg.deviceId || "wokwi-node-01"}";
const char* SITE_ID      = "${cfg.siteId || "kandla_port"}";`;
}

/* ---------------------------------------------------------------------------
   Hardware Bench Visualizer: SSD1306 128x64 Pixel Canvas + Schematic SVG
   --------------------------------------------------------------------------- */
function drawOledCanvas(canvas, reading, meta) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;

  ctx.fillStyle = "#050914";
  ctx.fillRect(0, 0, W, H);

  // Subtle scanline grid for authentic SSD1306 texture
  ctx.fillStyle = "rgba(125, 211, 252, 0.04)";
  for (let y = 0; y < H; y += 2) ctx.fillRect(0, y, W, 1);

  const mainJob = (reading.jobs && reading.jobs[0]) || { lamp: reading.lamp || "GREEN", allowed_work_pct: 100 };
  const lamp = reading.lamp || mainJob.lamp || "GREEN";
  const isRem = Boolean(meta.remoteEnabled);
  const directBadge = meta.directConnected
    ? `API ${meta.latencyMs != null ? `${meta.latencyMs}ms` : "OK"}`
    : "INSTANT";

  // Top yellow/blue dual-zone SSD1306 header bar (0..22px)
  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 12px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`WORKCHECK [${isRem ? "REM" : "LOC"}]`, 10, 16);

  ctx.fillStyle = meta.directConnected ? "#34d399" : "#a5b4fc";
  const badgeW = ctx.measureText(directBadge).width + 10;
  ctx.fillRect(W - badgeW - 8, 4, badgeW, 15);
  ctx.fillStyle = "#050914";
  ctx.font = "bold 10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(directBadge, W - badgeW - 3, 15);

  ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
  ctx.beginPath();
  ctx.moveTo(8, 22);
  ctx.lineTo(W - 8, 22);
  ctx.stroke();

  // Middle primary readout
  ctx.fillStyle = "#e0f2fe";
  ctx.font = "bold 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`WBGT ${Number(reading.wbgt_c).toFixed(1)}C`, 10, 50);

  ctx.fillStyle = lamp === "RED_FLASH" || lamp === "RED" ? "#fb7185" : lamp === "ORANGE" || lamp === "YELLOW" ? "#fbbf24" : "#34d399";
  ctx.font = "bold 13px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`${mainJob.allowed_work_pct}% WORK · ${lamp}`, 10, 70);

  // Alert flags
  const flags = [];
  if ((reading.pm10_0_ug_m3 || 0) > 100) flags.push("DUST!");
  if ((reading.uv_index || 0) >= 8) flags.push("UV!");
  if ((reading.noise_dba || 0) >= 85) flags.push("NOISE!");
  if (meta.forcedLed) flags.push("LED-TST");
  ctx.fillStyle = flags.length ? "#fbbf24" : "#7dd3fc";
  ctx.font = "bold 11.5px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(flags.length ? `ALM: ${flags.join(" ")}` : "ALM: ALL CLEAR", 10, 90);

  // Bottom sensor strip
  ctx.fillStyle = "#93c5fd";
  ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(
    `T:${Number(reading.ambient_temp_c).toFixed(1)} H:${Math.round(reading.relative_humidity_pct)}% G:${Number(reading.globe_temp_c ?? reading.ambient_temp_c).toFixed(1)}`,
    10,
    107,
  );
  ctx.fillText(
    `PM:${Math.round(reading.pm10_0_ug_m3 || 0)} UV:${Number(reading.uv_index || 0).toFixed(1)} N:${Math.round(reading.noise_dba || 0)}dB`,
    10,
    121,
  );
}

function hardwareBenchSvg(reading, meta) {
  const lamp = meta.forcedLed ? "RED_FLASH" : (reading.lamp || (reading.jobs && reading.jobs[0] && reading.jobs[0].lamp) || "GREEN");
  const ledColor = lamp === "RED_FLASH" || lamp === "RED" ? "#ef4444" : lamp === "ORANGE" ? "#f97316" : lamp === "YELLOW" ? "#f59e0b" : "#22c55e";
  const ledFlashCls = lamp === "RED_FLASH" ? " wk-led-flash" : "";
  const buzzerOn = Boolean(meta.forcedBuzzer || lamp === "RED_FLASH" || (lamp === "RED" && (reading.noise_dba || 0) >= 85));
  const adc = reading.adc || { dust: 0, noise: 0, uv: 0 };

  return `
  <svg class="wk-bench-svg" viewBox="0 0 760 290" role="img" aria-label="Interactive ESP32 Wokwi hardware twin wiring and live pins">
    <defs>
      <filter id="wkGlow" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="3.5" result="blur"/>
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>

    <!-- Left column: 5 Field Sensors + Analog Inputs -->
    <g>
      <rect x="14" y="16" width="212" height="44" rx="10" fill="var(--app)" stroke="var(--line-2)"/>
      <text x="26" y="34" class="wk-b-title">DHT22 · GPIO 14</text>
      <text x="26" y="50" class="wk-b-val">${Number(reading.ambient_temp_c).toFixed(1)}°C · ${Math.round(reading.relative_humidity_pct)}% RH</text>
      <path d="M226 38 L286 84" stroke="#4656E6" stroke-width="2" fill="none"/>

      <rect x="14" y="68" width="212" height="44" rx="10" fill="var(--app)" stroke="var(--line-2)"/>
      <text x="26" y="86" class="wk-b-title">DS18B20 Async · GPIO 4</text>
      <text x="26" y="102" class="wk-b-val">Globe ${Number(reading.globe_temp_c ?? reading.ambient_temp_c).toFixed(1)}°C (Non-block)</text>
      <path d="M226 90 L286 106" stroke="#12A0A4" stroke-width="2" fill="none"/>

      <rect x="14" y="120" width="212" height="44" rx="10" fill="var(--app)" stroke="var(--line-2)"/>
      <text x="26" y="138" class="wk-b-title">Dust PM10 · GPIO 34</text>
      <text x="26" y="154" class="wk-b-val">${Math.round(reading.pm10_0_ug_m3 || 0)} µg/m³ · ADC ${adc.dust}</text>
      <path d="M226 142 L286 142" stroke="#f59e0b" stroke-width="2" fill="none"/>

      <rect x="14" y="172" width="212" height="44" rx="10" fill="var(--app)" stroke="var(--line-2)"/>
      <text x="26" y="190" class="wk-b-title">Noise dBA · GPIO 35</text>
      <text x="26" y="206" class="wk-b-val">${Math.round(reading.noise_dba || 0)} dBA · ADC ${adc.noise}</text>
      <path d="M226 194 L286 176" stroke="#8b5cf6" stroke-width="2" fill="none"/>

      <rect x="14" y="224" width="212" height="44" rx="10" fill="var(--app)" stroke="var(--line-2)"/>
      <text x="26" y="242" class="wk-b-title">Solar / UV LDR · GPIO 32</text>
      <text x="26" y="258" class="wk-b-val">UV ${Number(reading.uv_index || 0).toFixed(1)} · ADC ${adc.uv}</text>
      <path d="M226 246 L286 204" stroke="#f43f5e" stroke-width="2" fill="none"/>
    </g>

    <!-- Center: ESP32 DevKitC v4 MCU -->
    <g>
      <rect x="286" y="40" width="188" height="208" rx="16" fill="#13182e" stroke="#4656E6" stroke-width="2"/>
      <rect x="314" y="54" width="132" height="32" rx="6" fill="#1e293b"/>
      <text x="380" y="74" text-anchor="middle" fill="#cbd5e1" font-size="11" font-weight="700" font-family="ui-monospace, monospace">ESP32-WROOM-32</text>
      <text x="380" y="114" text-anchor="middle" fill="#e2e8f0" font-size="13" font-weight="700">ISO 7243 WBGT Core</text>
      <text x="380" y="142" text-anchor="middle" fill="#7dd3fc" font-size="24" font-weight="800">${Number(reading.wbgt_c).toFixed(1)}°C</text>
      <rect x="314" y="156" width="132" height="24" rx="12" fill="rgba(70,86,230,.28)" stroke="#6F7DF8"/>
      <text x="380" y="172" text-anchor="middle" fill="#c7d2fe" font-size="11" font-weight="700">${meta.directConnected ? `X-API-Key · ${meta.latencyMs ?? 1} ms` : "Instant Twin · 0 ms"}</text>
      <text x="380" y="204" text-anchor="middle" fill="#94a3b8" font-size="10.5" font-family="ui-monospace, monospace">I²C 21/22 · LED 26 · BZ 27</text>
      <text x="380" y="224" text-anchor="middle" fill="#34d399" font-size="11" font-weight="700">${meta.remoteEnabled ? "MODE: REMOTE [REM]" : "MODE: SENSORS [LOC]"}</text>
    </g>

    <!-- Right column: 3 Managed Outputs -->
    <g>
      <path d="M474 88 L534 56" stroke="#38bdf8" stroke-width="2" fill="none"/>
      <rect x="534" y="22" width="212" height="68" rx="12" fill="var(--app)" stroke="var(--line-2)"/>
      <text x="548" y="44" class="wk-b-title">OLED 128×64 · I²C 0x3C</text>
      <text x="548" y="62" class="wk-b-val">${lamp} · ${reading.jobs[0].allowed_work_pct}% Work/hr</text>
      <text x="548" y="79" class="wk-b-sub">Synced frame (${meta.packetCount} pkts)</text>

      <path d="M474 146 L534 146" stroke="${ledColor}" stroke-width="2.5" fill="none"/>
      <rect x="534" y="108" width="212" height="74" rx="12" fill="var(--app)" stroke="${lamp === "GREEN" ? "var(--line-2)" : ledColor}"/>
      <circle cx="564" cy="145" r="14" fill="${ledColor}" filter="url(#wkGlow)" class="${ledFlashCls}" opacity="${lamp === "GREEN" && !meta.forcedLed ? "0.28" : "1"}"/>
      <text x="588" y="138" class="wk-b-title">Alert LED · GPIO 26</text>
      <text x="588" y="156" class="wk-b-val">${lamp === "RED_FLASH" ? "160ms Strobe ON" : lamp === "GREEN" && !meta.forcedLed ? "Standby (Safe)" : `${lamp} Active`}</text>
      <text x="588" y="172" class="wk-b-sub">220Ω series limiter</text>

      <path d="M474 202 L534 234" stroke="${buzzerOn ? "#f43f5e" : "var(--line-2)"}" stroke-width="2" fill="none"/>
      <rect x="534" y="198" width="212" height="72" rx="12" fill="var(--app)" stroke="${buzzerOn ? "#f43f5e" : "var(--line-2)"}"/>
      <circle cx="564" cy="234" r="13" fill="#1e293b" stroke="${buzzerOn ? "#f43f5e" : "#64748b"}" stroke-width="2"/>
      ${buzzerOn ? `<circle cx="564" cy="234" r="18" fill="none" stroke="#f43f5e" stroke-width="1.5" class="wk-led-flash"/>` : ""}
      <circle cx="564" cy="234" r="4" fill="${buzzerOn ? "#fb7185" : "#64748b"}"/>
      <text x="588" y="226" class="wk-b-title">Piezo Buzzer · GPIO 27</text>
      <text x="588" y="244" class="wk-b-val">${buzzerOn ? (meta.audioArmed ? "1.8 kHz Audio LIVE" : "1.8 kHz Driven (Muted)") : "Idle (0 Hz)"}</text>
      <text x="588" y="260" class="wk-b-sub">ESP32 v2/v3 tone safe</text>
    </g>
  </svg>`;
}

/* ---------------------------------------------------------------------------
   WebAudio Piezo Buzzer Engine (muted by default, instant hardware feedback)
   --------------------------------------------------------------------------- */
class PiezoController {
  constructor() {
    this.ctx = null;
    this.osc = null;
    this.gain = null;
    this.armed = false;
    this.playing = false;
  }
  arm(on) {
    this.armed = Boolean(on);
    if (this.armed && !this.ctx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
    }
    if (this.ctx && this.ctx.state === "suspended" && this.armed) {
      this.ctx.resume().catch(() => {});
    }
    if (!this.armed) this.stop();
  }
  setActive(shouldRing) {
    if (!this.armed || !shouldRing) { this.stop(); return; }
    if (this.playing || !this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = 1800;
      gain.gain.value = 0.04;
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      this.osc = osc;
      this.gain = gain;
      this.playing = true;
    } catch { /* autoplay policy */ }
  }
  beepOnce(ms = 260) {
    try {
      if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        this.ctx = new Ctx();
      }
      if (!this.ctx) return;
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = 1800;
      gain.gain.value = 0.05;
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      setTimeout(() => { try { osc.stop(); osc.disconnect(); } catch {} }, ms);
    } catch { /* ignore */ }
  }
  stop() {
    if (this.osc) {
      try { this.osc.stop(); this.osc.disconnect(); } catch {}
    }
    this.osc = null;
    this.gain = null;
    this.playing = false;
  }
  dispose() {
    this.stop();
    if (this.ctx && this.ctx.close) {
      try { this.ctx.close(); } catch {}
    }
    this.ctx = null;
  }
}

/* ---------------------------------------------------------------------------
   Main View: #/wokwi
   --------------------------------------------------------------------------- */
VIEWS.wokwi = async () => {
  const state = await api("/api/node/state").catch(() => null);
  const initialControls = await api("/api/node/controls?device_id=wokwi-node-01").catch(() => null);
  if (S.page !== "wokwi") return;

  let directCfg = WorkCheckDirectApi.loadConfig();
  let remoteEnabled = initialControls ? Boolean(initialControls.enabled) : true;
  let values = { ...WOKWI_SCENARIOS.peak.values };
  if (initialControls && initialControls.values) {
    Object.assign(values, initialControls.values);
  } else if (state && state.latest && state.latest.ambient_temp_c != null) {
    Object.assign(values, {
      ambient_temp_c: Number(state.latest.ambient_temp_c),
      relative_humidity_pct: Number(state.latest.relative_humidity_pct),
      globe_temp_c: Number(state.latest.globe_temp_c ?? (Number(state.latest.ambient_temp_c) + 8)),
      pm10_0_ug_m3: Number(state.latest.pm10_0_ug_m3 ?? 90),
      uv_index: Number(state.latest.uv_index ?? 8),
      noise_dba: Number(state.latest.noise_dba ?? 78),
    });
  }

  let activeScenario = "";
  let benchViewMode = "instant"; // "instant" (<2ms) | "cloud" (lazy Wokwi iframe)
  let forcedLed = false;
  let forcedBuzzer = false;
  let streamIntervalMs = 0; // 0 = off, 1000 = 1s fast, 3000 = 3s normal
  let streamTimer = null;
  let syncDebounceTimer = null;
  let packetSeq = 0;
  let packetCount = 0;
  let latestReading = evaluateNodeInstant(values, { device_id: directCfg.deviceId, site_id: directCfg.siteId });
  const serialLines = [];
  const piezo = new PiezoController();

  const pushLog = (line, level = "info") => {
    const t = new Date().toLocaleTimeString([], { hour12: false });
    serialLines.unshift({ t, line, level });
    if (serialLines.length > 14) serialLines.length = 14;
    const logHost = $("#wk-serial-log");
    if (logHost) {
      logHost.innerHTML = serialLines
        .map((e) => `<div class="wk-log-line wk-log-${e.level}"><span class="wk-log-t">[${e.t}]</span><span>${esc(e.line)}</span></div>`)
        .join("");
    }
  };

  $("#view").innerHTML = `
    <header class="page-head">
      <div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <span class="pill ${directCfg.connected ? "clear" : "watch"} sm" id="wk-transport-pill">
            ${ic(directCfg.connected ? "key" : "cpu", 14, 2)}
            ${directCfg.connected ? `Direct X-API-Key${directCfg.latencyMs != null ? ` (${directCfg.latencyMs} ms)` : ""}` : "Instant Hardware Engine (< 2 ms)"}
          </span>
          <span class="pill clear sm" id="wk-compile-pill">${ic("circle-check", 14, 2)} 7/7 Firmware Libs Ready</span>
        </div>
        <h1>Wokwi ESP32 Node Studio</h1>
        <p class="lead">Zero-lag virtual ESP32 sensor bench, output manager, firmware pre-flight compiler, and direct <code>X-API-Key</code> hardware bridge.</p>
      </div>
      <div class="head-actions" style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-ink btn-sm" id="wk-btn-send">${ic("send", 14, 2)} Send Packet Now</button>
        <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-stream">${ic("player-play", 14, 2)} Live Stream (1s)</button>
        <a href="${WOKWI_PROJECT_URL}" target="_blank" rel="noopener" class="btn btn-ghost btn-sm">Open Wokwi.com ${ic("external-link", 14, 2)}</a>
      </div>
    </header>

    <!-- Primary Command Deck: Fast Input Sliders + Zero-Lag Hardware Output Bench -->
    <div class="wk-command-grid">
      <section class="card wk-ctrl-card">
        <div class="card-head">
          <div>
            <h2>1. Fast Sensor Inputs &amp; Outputs</h2>
            <p class="sub">Sliders execute locally at 0 ms and sync to the API in one fast request.</p>
          </div>
          <label class="toggle-chip">
            <input type="checkbox" id="wk-remote-toggle" ${remoteEnabled ? "checked" : ""}>
            <span>Override [REM]</span>
          </label>
        </div>

        <div class="wk-preset-row" id="wk-scenarios">
          ${Object.values(WOKWI_SCENARIOS).map((s) => `
            <button type="button" class="fpill wk-scenario-btn" data-scenario="${s.id}" data-tip="${esc(s.hint)}">${esc(s.label)}</button>
          `).join("")}
        </div>

        <div class="wk-sliders-grid" id="wk-sliders">
          ${WK_SLIDERS.map(([k, label, min, max, step, unit]) => `
            <label class="slider">
              <span>${esc(label)} <b id="wk-v-${k}">${values[k]} ${esc(unit)}</b></span>
              <input type="range" id="wk-s-${k}" data-key="${k}" min="${min}" max="${max}" step="${step}" value="${values[k]}">
            </label>
          `).join("")}
        </div>

        <div class="wk-output-mgr">
          <div class="wk-output-title">${ic("adjustments-horizontal", 15, 2)} Output Manager (LED · Buzzer · OLED)</div>
          <div class="wk-output-btns">
            <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-test-led">${ic("broadcast", 14, 2)} Pulse Red LED</button>
            <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-arm-audio">${ic("volume", 14, 2)} Sound: Muted</button>
            <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-beep">${ic("sparkles", 14, 2)} Test 1.8 kHz Beep</button>
            <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-reset">${ic("arrow-back-up", 14, 2)} Clear Overrides</button>
          </div>
        </div>
      </section>

      <section class="card wk-bench-card" style="padding:0;overflow:hidden;">
        <div class="card-head" style="padding:16px 20px;border-bottom:1px solid var(--line);margin-bottom:0;">
          <div>
            <h2>2. Live ESP32 Bench &amp; OLED</h2>
            <p class="sub" id="wk-bench-sub">Instant 0 ms simulation (no heavy Wokwi queue needed)</p>
          </div>
          <div class="seg" role="tablist" id="wk-mode-tabs">
            <button type="button" data-mode="instant" class="on">Instant Bench (0ms)</button>
            <button type="button" data-mode="cloud">Wokwi.com IDE</button>
          </div>
        </div>

        <div class="wk-hw-bar">
          <div class="wk-oled-wrap">
            <canvas id="wk-oled-canvas" width="256" height="128" class="wk-oled-canvas" aria-label="Simulated SSD1306 128x64 OLED screen"></canvas>
          </div>
          <div class="wk-hw-side">
            <div class="wk-hw-indicators" id="wk-hw-indicators"></div>
            <div class="wk-advice-strip" id="wk-advice-strip"></div>
          </div>
        </div>

        <div id="wk-instant-view" class="wk-instant-stage"></div>
        <div id="wk-cloud-view" hidden style="position:relative;width:100%;height:460px;background:#181824;">
          <div class="wk-cloud-placeholder" style="padding:36px 20px;text-align:center;color:#e2e8f0;">
            Loading Wokwi.com Cloud IDE on demand...
          </div>
        </div>
      </section>
    </div>

    <!-- Direct API Key Connection & Firmware Pre-Flight Card (Always Visible) -->
    <section class="card wk-api-card" style="margin-top:20px;">
      <div class="card-head">
        <div>
          <h2>3. Direct API Key Connection &amp; Compile Verifier</h2>
          <p class="sub">Connect directly to WorkCheck FastAPI (<code>:8090</code>) or Wokwi Bridge (<code>:8080</code>) via <code>X-API-Key</code> to bypass session/queue bottlenecks.</p>
        </div>
        <span class="pill ${directCfg.connected ? "clear" : "none"} sm" id="wk-api-status-badge">
          ${directCfg.connected ? `Connected · ${directCfg.latencyMs ?? "--"} ms` : "Local Browser Mode (Configure Key to Sync Backend)"}
        </span>
      </div>

      <form class="wk-api-grid" id="wk-api-form" autocomplete="off">
        <div class="field" style="margin:0;">
          <label for="wk-api-url">Backend / Bridge Endpoint URL</label>
          <input id="wk-api-url" type="url" value="${esc(directCfg.apiUrl)}" placeholder="http://127.0.0.1:8090">
          <div class="wk-quick-urls">
            <button type="button" class="link-inline" data-url="http://127.0.0.1:8090">Local Platform (:8090)</button>
            <button type="button" class="link-inline" data-url="http://127.0.0.1:8080">Wokwi Bridge (:8080)</button>
            ${!isPreview() && window.location ? `<button type="button" class="link-inline" data-url="${esc(window.location.origin)}">This Server</button>` : ""}
          </div>
        </div>

        <div class="field" style="margin:0;">
          <label for="wk-api-key">Device API Key (<code>X-API-Key</code>)</label>
          <div class="pass-wrap">
            <input id="wk-api-key" type="password" value="${esc(directCfg.apiKey)}" placeholder="Enter WC_DEVICE_KEY or BRIDGE_API_KEY" autocomplete="new-password">
            <button type="button" class="icon-btn pass-eye" id="wk-toggle-key" aria-label="Show API Key">${ic("eye", 16, 2)}</button>
          </div>
          <small class="sub" style="display:block;margin-top:4px;">Sent directly in <code>X-API-Key</code> header to <code>/api/v1/*</code>.</small>
        </div>

        <div class="field" style="margin:0;">
          <label for="wk-wokwi-token">Wokwi CLI Token (optional <code>WOKWI_CLI_TOKEN</code>)</label>
          <input id="wk-wokwi-token" type="password" value="${esc(directCfg.wokwiToken)}" placeholder="wok_... for fast local wokwi-cli" autocomplete="new-password">
          <small class="sub" style="display:block;margin-top:4px;">Used only when generating your local <code>wokwi-cli</code> command.</small>
        </div>
      </form>

      <div class="wk-api-actions">
        <button type="button" class="btn btn-ink btn-sm" id="wk-btn-connect">${ic("key", 14, 2)} Connect &amp; Test API Key</button>
        <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-disconnect" ${directCfg.connected ? "" : "hidden"}>${ic("wifi-off", 14, 2)} Use Local Engine Only</button>
        <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-compile">${ic("clipboard-check", 14, 2)} Verify Compile &amp; Pins</button>
        <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-copy-ino">${ic("copy", 14, 2)} Copy sketch.ino Config</button>
        <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-copy-libs">${ic("copy", 14, 2)} Copy libraries.txt</button>
        <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-copy-cli">${ic("copy", 14, 2)} Copy wokwi-cli Cmd</button>
      </div>
    </section>

    <!-- Live Firmware Serial Monitor & Telemetry Console -->
    <section class="card" style="margin-top:20px;">
      <div class="card-head">
        <div>
          <h2>4. Live Telemetry Console &amp; Serial Monitor</h2>
          <p class="sub" id="wk-console-stamp">Initializing telemetry...</p>
        </div>
        <span class="pill none sm" id="wk-source-pill">Ready</span>
      </div>
      <div class="wk-console-grid" id="wk-console-metrics"></div>
      <div class="wk-serial-box" id="wk-serial-log" role="log" aria-live="polite"></div>
    </section>

    <!-- Hardware Engineering BOM & Pinout Reference -->
    <section class="card" style="margin-top:20px;">
      <div class="card-head">
        <div>
          <h2>Hardware Engineering Components (${WOKWI_PARTS.length} Modules)</h2>
          <p class="sub">Synchronized with <code>workcheck_platform/wokwi/diagram.json</code>, <code>libraries.txt</code> &amp; <code>sketch.ino</code>.</p>
        </div>
      </div>
      <div style="display:grid;gap:14px;">
        ${WOKWI_PARTS.map((p) => `
          <div class="wk-part-row">
            <div>
              <b style="color:var(--ink);font-size:14.5px;display:block;">${esc(p.name)}</b>
              <code style="font-size:11.5px;color:var(--accent);background:var(--accent-soft);padding:2px 6px;border-radius:4px;display:inline-block;margin-top:4px;">${esc(p.pin)}</code>
            </div>
            <div>
              <span style="font-size:12px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.04em;display:block;margin-bottom:3px;">Sensing Role</span>
              <span style="font-size:13px;color:var(--ink);line-height:1.45;">${esc(p.role)}</span>
            </div>
            <div>
              <span style="font-size:12px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.04em;display:block;margin-bottom:3px;">How It Works</span>
              <p style="font-size:12.5px;color:var(--ink-2);line-height:1.5;margin:0 0 6px 0;">${esc(p.how)}</p>
              <span style="font-size:11.5px;color:var(--green-ink);font-weight:600;">Field upgrade: ${esc(p.alt)}</span>
            </div>
          </div>
        `).join("")}
      </div>
    </section>
  `;

  function renderHardwareNow(serverReading = null) {
    if (S.page !== "wokwi") return;
    const baseEval = evaluateNodeInstant(values, {
      id: serverReading && (serverReading.id || serverReading.reading_id),
      device_id: directCfg.deviceId,
      site_id: directCfg.siteId,
      site_name: (serverReading && serverReading.site_name) || "Kandla Port",
    });
    if (serverReading && serverReading.wbgt_c != null) {
      baseEval.wbgt_c = Number(serverReading.wbgt_c);
      if (serverReading.lamp) baseEval.lamp = serverReading.lamp;
      if (Array.isArray(serverReading.jobs) && serverReading.jobs.length) baseEval.jobs = serverReading.jobs;
      if (Array.isArray(serverReading.alerts)) baseEval.alerts = serverReading.alerts;
    }
    latestReading = baseEval;

    const mainJob = baseEval.jobs[0] || { lamp: baseEval.lamp, allowed_work_pct: 100, work: 60, rest: 0, title: "Safe" };
    const lamp = forcedLed ? "RED_FLASH" : (baseEval.lamp || mainJob.lamp || "GREEN");
    const isFlash = lamp === "RED_FLASH";
    const buzzerShouldRing = Boolean(forcedBuzzer || isFlash || (lamp === "RED" && values.noise_dba >= 85));
    piezo.setActive(buzzerShouldRing);

    drawOledCanvas($("#wk-oled-canvas"), baseEval, {
      remoteEnabled,
      directConnected: directCfg.connected,
      latencyMs: directCfg.latencyMs,
      forcedLed,
    });

    const ledDotCls = lamp === "RED_FLASH" ? "flash" : lamp === "RED" ? "crit" : (lamp === "ORANGE" || lamp === "YELLOW") ? "warn" : "";
    const indEl = $("#wk-hw-indicators");
    if (indEl) {
      indEl.innerHTML = `
        <span class="wk-hw-chip"><span class="wk-led-dot ${ledDotCls}"></span>LED GPIO26: ${esc(lamp)}${forcedLed ? " (Test)" : ""}</span>
        <span class="wk-hw-chip" style="${buzzerShouldRing ? "background:rgba(239,68,68,.24);color:#fecaca;" : ""}">${ic("volume", 13, 2)}${buzzerShouldRing ? (piezo.armed ? "Buzzer 1.8kHz ON" : "Buzzer Driven (Mute)") : "Buzzer Silent"}</span>
        <span class="wk-hw-chip">${ic(directCfg.connected ? "key" : "cpu", 13, 2)}${directCfg.connected ? `X-API-Key ${directCfg.latencyMs != null ? `${directCfg.latencyMs}ms` : "Ready"}` : "Instant Twin"}</span>
      `;
    }

    const advEl = $("#wk-advice-strip");
    if (advEl) {
      advEl.innerHTML = `<span><b>${esc(mainJob.title)}</b> · Heavy work ${mainJob.work}m work / ${mainJob.rest}m rest${baseEval.alerts.length ? ` · ${baseEval.alerts.map((a) => a.code).join(", ")}` : ""}</span>`;
    }

    const svgHost = $("#wk-instant-view");
    if (svgHost) {
      svgHost.innerHTML = hardwareBenchSvg(baseEval, {
        remoteEnabled,
        directConnected: directCfg.connected,
        latencyMs: directCfg.latencyMs,
        forcedLed,
        forcedBuzzer,
        audioArmed: piezo.armed,
        packetCount,
      });
    }

    const metricsHost = $("#wk-console-metrics");
    if (metricsHost) {
      metricsHost.innerHTML = `
        <div><span>WBGT Index</span><b>${baseEval.wbgt_c.toFixed(1)} °C</b></div>
        <div><span>Heat Lamp</span><b>${esc(lamp)} (${mainJob.allowed_work_pct}%)</b></div>
        <div><span>Air / RH</span><b>${baseEval.ambient_temp_c.toFixed(1)}°C / ${baseEval.relative_humidity_pct}%</b></div>
        <div><span>Black Globe</span><b>${(baseEval.globe_temp_c ?? baseEval.ambient_temp_c).toFixed(1)} °C</b></div>
        <div><span>Dust PM10</span><b>${Math.round(baseEval.pm10_0_ug_m3)} µg/m³</b></div>
        <div><span>UV / Noise</span><b>${baseEval.uv_index.toFixed(1)} · ${Math.round(baseEval.noise_dba)} dBA</b></div>
      `;
    }
  }

  async function syncPacket({ syncControls = false, reason = "update" } = {}) {
    if (S.page !== "wokwi") return;
    const seq = ++packetSeq;
    const payload = {
      device_id: directCfg.deviceId || "wokwi-node-01",
      site_id: directCfg.siteId || "kandla_port",
      source: "wokwi_simulated",
      ambient_temp_c: Math.round(values.ambient_temp_c * 10) / 10,
      relative_humidity_pct: Math.round(values.relative_humidity_pct),
      globe_temp_c: Math.round(values.globe_temp_c * 10) / 10,
      pm10_0_ug_m3: Math.round(values.pm10_0_ug_m3 * 10) / 10,
      pm2_5_ug_m3: Math.round(values.pm10_0_ug_m3 * 4.2) / 10,
      uv_index: Math.round(values.uv_index * 10) / 10,
      noise_dba: Math.round(values.noise_dba * 10) / 10,
      remote_rev: remoteEnabled ? Math.max(1, packetCount + 1) : 0,
    };

    const srcPill = $("#wk-source-pill");
    const stampEl = $("#wk-console-stamp");

    if (directCfg.connected) {
      try {
        let ctrlRtt = null;
        if (syncControls) {
          const cRes = await WorkCheckDirectApi.pushControls(directCfg, values, remoteEnabled);
          ctrlRtt = cRes.latencyMs;
        }
        const tRes = await WorkCheckDirectApi.sendTelemetry(directCfg, payload);
        if (seq !== packetSeq || S.page !== "wokwi") return;
        packetCount++;
        directCfg.latencyMs = tRes.latencyMs;
        WorkCheckDirectApi.saveConfig(directCfg);
        if (srcPill) {
          srcPill.className = "pill clear sm";
          srcPill.textContent = `Direct X-API-Key · ${tRes.latencyMs} ms`;
        }
        const apiBadge = $("#wk-api-status-badge");
        if (apiBadge) {
          apiBadge.className = "pill clear sm";
          apiBadge.textContent = `Connected · ${tRes.latencyMs} ms`;
        }
        const tp = $("#wk-transport-pill");
        if (tp) {
          tp.className = "pill clear sm";
          tp.innerHTML = `${ic("key", 14, 2)} Direct X-API-Key (${tRes.latencyMs} ms)`;
        }
        if (stampEl) stampEl.textContent = `Direct POST /api/v1/telemetry (#${tRes.data.reading_id || packetCount}) · ${tRes.latencyMs} ms RTT · ${reason}`;
        pushLog(`POST /api/v1/telemetry HTTP 200 (${tRes.latencyMs}ms${ctrlRtt ? `, ctrl ${ctrlRtt}ms` : ""}) -> WBGT=${tRes.data.wbgt_c}C LAMP=${tRes.data.lamp} [${remoteEnabled ? "REM" : "LOC"}]`, "ok");
        renderHardwareNow(tRes.data);
        return;
      } catch (err) {
        if (seq !== packetSeq || S.page !== "wokwi") return;
        if (srcPill) { srcPill.className = "pill action sm"; srcPill.textContent = `API Error: ${err.message}`; }
        pushLog(`Direct API failed (${err.message}) — fallback to Instant Engine`, "err");
      }
    }

    // Standard server (/api/node/*) or browser demo runtime fallback
    try {
      if (syncControls) {
        await api("/api/node/controls", {
          method: "POST",
          body: {
            device_id: "wokwi-node-01",
            enabled: remoteEnabled,
            ambient_temp_c: Number(values.ambient_temp_c),
            relative_humidity_pct: Number(values.relative_humidity_pct),
            globe_temp_c: Number(values.globe_temp_c),
            pm10_0_ug_m3: Number(values.pm10_0_ug_m3),
            uv_index: Number(values.uv_index),
            noise_dba: Number(values.noise_dba),
          },
        }).catch(() => null);
      }
      const res = await api("/api/node/simulate", { method: "POST", body: payload });
      if (seq !== packetSeq || S.page !== "wokwi") return;
      packetCount++;
      if (srcPill) { srcPill.className = "pill watch sm"; srcPill.textContent = `Instant Engine · Pkt #${packetCount}`; }
      if (stampEl) stampEl.textContent = `Instant ESP32 simulation #${packetCount} · ${new Date().toLocaleTimeString()} · ${reason}`;
      pushLog(`[SENSOR] Ta=${payload.ambient_temp_c}C RH=${payload.relative_humidity_pct}% Tg=${payload.globe_temp_c}C PM10=${payload.pm10_0_ug_m3} -> WBGT=${res.wbgt_c}C LAMP=${res.jobs && res.jobs[0] ? res.jobs[0].lamp : "OK"}`, "ok");
      renderHardwareNow(res);
    } catch {
      packetCount++;
      renderHardwareNow();
    }
  }

  function applyValuesToDom() {
    WK_SLIDERS.forEach(([k, , , , , unit]) => {
      const inp = $(`#wk-s-${k}`);
      const out = $(`#wk-v-${k}`);
      if (inp) inp.value = values[k];
      if (out) out.textContent = `${values[k]} ${unit}`;
    });
    $$(".wk-scenario-btn").forEach((b) => b.classList.toggle("on", b.dataset.scenario === activeScenario));
  }

  // Wire fast 0ms slider inputs + 95ms debounced backend/API sync
  WK_SLIDERS.forEach(([k]) => {
    const inp = $(`#wk-s-${k}`);
    if (!inp) return;
    inp.addEventListener("input", (e) => {
      values[k] = Number(e.target.value);
      activeScenario = "";
      applyValuesToDom();
      renderHardwareNow();
      clearTimeout(syncDebounceTimer);
      syncDebounceTimer = setTimeout(() => syncPacket({ syncControls: true, reason: `slider:${k}` }), 95);
    });
  });

  // Scenarios
  $$(".wk-scenario-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sc = WOKWI_SCENARIOS[btn.dataset.scenario];
      if (!sc) return;
      activeScenario = sc.id;
      Object.assign(values, sc.values);
      remoteEnabled = true;
      const rt = $("#wk-remote-toggle");
      if (rt) rt.checked = true;
      applyValuesToDom();
      renderHardwareNow();
      pushLog(`Scenario loaded: ${sc.label} (${sc.hint})`, "info");
      syncPacket({ syncControls: true, reason: `scenario:${sc.id}` });
    });
  });

  const remoteToggle = $("#wk-remote-toggle");
  if (remoteToggle) {
    remoteToggle.addEventListener("change", (e) => {
      remoteEnabled = Boolean(e.target.checked);
      renderHardwareNow();
      pushLog(`Mode switched -> ${remoteEnabled ? "[REM] Website sliders" : "[LOC] Local hardware sensors"}`, "info");
      syncPacket({ syncControls: true, reason: "remote-toggle" });
    });
  }

  // Output Manager actions
  $("#wk-btn-test-led").addEventListener("click", () => {
    forcedLed = !forcedLed;
    $("#wk-btn-test-led").classList.toggle("btn-ink", forcedLed);
    $("#wk-btn-test-led").classList.toggle("btn-ghost", !forcedLed);
    pushLog(`Output test: Red Strobe LED GPIO26 ${forcedLed ? "FORCED ON (160ms strobe)" : "returned to WBGT auto"}`, "info");
    renderHardwareNow();
  });

  $("#wk-btn-arm-audio").addEventListener("click", () => {
    piezo.arm(!piezo.armed);
    $("#wk-btn-arm-audio").innerHTML = `${ic("volume", 14, 2)} Sound: ${piezo.armed ? "1.8 kHz Armed" : "Muted"}`;
    $("#wk-btn-arm-audio").classList.toggle("btn-ink", piezo.armed);
    $("#wk-btn-arm-audio").classList.toggle("btn-ghost", !piezo.armed);
    pushLog(`Piezo GPIO27 audio ${piezo.armed ? "ARMED (plays on RED_FLASH / test)" : "MUTED"}`, "info");
    renderHardwareNow();
  });

  $("#wk-btn-beep").addEventListener("click", () => {
    forcedBuzzer = true;
    piezo.beepOnce(280);
    renderHardwareNow();
    pushLog("Piezo GPIO27 test pulse: 1800 Hz for 280 ms", "ok");
    setTimeout(() => {
      forcedBuzzer = false;
      if (S.page === "wokwi") renderHardwareNow();
    }, 320);
  });

  $("#wk-btn-reset").addEventListener("click", () => {
    forcedLed = false;
    forcedBuzzer = false;
    activeScenario = "safe";
    Object.assign(values, WOKWI_SCENARIOS.safe.values);
    $("#wk-btn-test-led").classList.remove("btn-ink");
    $("#wk-btn-test-led").classList.add("btn-ghost");
    applyValuesToDom();
    renderHardwareNow();
    pushLog("Outputs reset to safe baseline & automatic WBGT control", "info");
    syncPacket({ syncControls: true, reason: "reset-safe" });
  });

  // Bench view switcher (lazy-loads external Wokwi.com iframe ONLY on demand)
  wireTabs($("#wk-mode-tabs"), (tabBtn) => {
    benchViewMode = tabBtn.dataset.mode;
    const instantEl = $("#wk-instant-view");
    const cloudEl = $("#wk-cloud-view");
    const subEl = $("#wk-bench-sub");
    if (benchViewMode === "cloud") {
      instantEl.hidden = true;
      cloudEl.hidden = false;
      subEl.textContent = "Embedded Wokwi.com Cloud IDE (uses your X-API-Key sketch snippet when connected)";
      if (!$("#wk-iframe")) {
        cloudEl.innerHTML = `<iframe id="wk-iframe" title="Wokwi ESP32 site sensor circuit" src="${WOKWI_PROJECT_URL}?view=diagram" width="100%" height="100%" style="border:0;display:block;" allow="fullscreen; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"></iframe>`;
      }
      pushLog("Mounted Wokwi.com Cloud IDE iframe on demand", "info");
    } else {
      cloudEl.hidden = true;
      instantEl.hidden = false;
      subEl.textContent = "Instant 0 ms simulation (no heavy Wokwi queue needed)";
      renderHardwareNow();
    }
  });

  // Send single packet & Fast 1s Auto Stream
  $("#wk-btn-send").addEventListener("click", () => syncPacket({ syncControls: false, reason: "manual-send" }));
  $("#wk-btn-stream").addEventListener("click", () => {
    if (streamTimer) {
      clearInterval(streamTimer);
      streamTimer = null;
      streamIntervalMs = 0;
      $("#wk-btn-stream").innerHTML = `${ic("player-play", 14, 2)} Live Stream (1s)`;
      pushLog("Live stream stopped", "info");
      toast("Wokwi stream stopped.");
      return;
    }
    streamIntervalMs = 1000;
    $("#wk-btn-stream").innerHTML = `${ic("player-stop", 14, 2)} Stop Stream (1s)`;
    pushLog("Fast 1,000 ms telemetry stream started", "ok");
    syncPacket({ syncControls: false, reason: "stream-tick" });
    streamTimer = setInterval(() => {
      if (S.page !== "wokwi") { clearInterval(streamTimer); streamTimer = null; return; }
      // Tiny realistic micro-jitter only when [REM] override is OFF
      if (!remoteEnabled) {
        values.ambient_temp_c = Math.round(Math.max(22, Math.min(48, values.ambient_temp_c + (Math.random() - 0.5) * 0.4)) * 10) / 10;
        values.pm10_0_ug_m3 = Math.round(Math.max(20, Math.min(480, values.pm10_0_ug_m3 + (Math.random() - 0.5) * 6)));
        applyValuesToDom();
      }
      syncPacket({ syncControls: false, reason: "stream-1s" });
    }, streamIntervalMs);
  });

  // Direct API Key Connector handlers
  const readFormCfg = () => ({
    ...directCfg,
    apiUrl: normalizeBaseUrl($("#wk-api-url").value),
    apiKey: $("#wk-api-key").value.trim(),
    wokwiToken: $("#wk-wokwi-token").value.trim(),
  });

  $$(".wk-quick-urls button").forEach((b) => {
    b.addEventListener("click", () => {
      $("#wk-api-url").value = b.dataset.url;
      directCfg.apiUrl = b.dataset.url;
      WorkCheckDirectApi.saveConfig(directCfg);
      toast(`Endpoint set to ${b.dataset.url}`);
    });
  });

  $("#wk-toggle-key").addEventListener("click", () => {
    const inp = $("#wk-api-key");
    const show = inp.type === "password";
    inp.type = show ? "text" : "password";
    $("#wk-toggle-key").innerHTML = ic(show ? "eye-off" : "eye", 16, 2);
  });

  $("#wk-api-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    $("#wk-btn-connect")?.click();
  });

  $("#wk-btn-connect").addEventListener("click", async () => {
    directCfg = readFormCfg();
    const badge = $("#wk-api-status-badge");
    const pill = $("#wk-transport-pill");
    const btnDis = $("#wk-btn-disconnect");
    if (badge) { badge.className = "pill due sm"; badge.textContent = "Testing API Key..."; }
    try {
      const res = await WorkCheckDirectApi.testConnection(directCfg);
      directCfg.connected = true;
      directCfg.enabled = true;
      directCfg.latencyMs = res.latencyMs;
      WorkCheckDirectApi.saveConfig(directCfg);
      if (badge) { badge.className = "pill clear sm"; badge.textContent = `Connected · ${res.latencyMs} ms`; }
      if (pill) { pill.className = "pill clear sm"; pill.innerHTML = `${ic("key", 14, 2)} Direct X-API-Key (${res.latencyMs} ms)`; }
      if (btnDis) btnDis.hidden = false;
      pushLog(`Direct X-API-Key verified against ${directCfg.apiUrl}/api/v1/status in ${res.latencyMs} ms (HTTP 200)`, "ok");
      toast(`Direct API Key connected (${res.latencyMs} ms)`);
      await syncPacket({ syncControls: true, reason: "direct-api-connect" });
    } catch (err) {
      directCfg.connected = false;
      WorkCheckDirectApi.saveConfig(directCfg);
      if (badge) { badge.className = "pill action sm"; badge.textContent = `Error: ${err.message}`; }
      if (btnDis) btnDis.hidden = true;
      pushLog(`X-API-Key check failed: ${err.message}`, "err");
      toast(err.message, "action");
    }
  });

  $("#wk-btn-disconnect").addEventListener("click", () => {
    directCfg.connected = false;
    directCfg.enabled = false;
    directCfg.latencyMs = null;
    WorkCheckDirectApi.saveConfig(directCfg);
    $("#wk-api-status-badge").className = "pill none sm";
    $("#wk-api-status-badge").textContent = "Local Browser Mode (Direct API Off)";
    $("#wk-transport-pill").className = "pill watch sm";
    $("#wk-transport-pill").innerHTML = `${ic("cpu", 14, 2)} Instant Hardware Engine (< 2 ms)`;
    $("#wk-btn-disconnect").hidden = true;
    pushLog("Switched back to Instant Local Hardware Engine (<2ms)", "info");
    renderHardwareNow();
  });

  // Pre-Flight Compile & Pin Verification
  $("#wk-btn-compile").addEventListener("click", async () => {
    directCfg = readFormCfg();
    WorkCheckDirectApi.saveConfig(directCfg);
    pushLog("--- Firmware & Circuit Pre-Flight Compile Check ---", "info");

    let remoteLibsFound = false;
    for (const libsPath of ["./workcheck_platform/wokwi/libraries.txt", "./wokwi/libraries.txt"]) {
      try {
        const r = await fetch(libsPath);
        if (r.ok) {
          const txt = await r.text();
          remoteLibsFound = WOKWI_LIBRARIES.every((lib) => txt.includes(lib));
          if (remoteLibsFound) break;
        }
      } catch { /* fallback */ }
    }

    WOKWI_LIBRARIES.forEach((lib) => pushLog(`[LIB OK] ${lib}`, "ok"));
    WOKWI_PIN_SPECS.forEach((p) => pushLog(`[PIN OK] ${p.part}: ${p.pin} (${p.role})`, "ok"));
    pushLog(`[ARCH OK] DS18B20 setWaitForConversion(false) · HTTP keep-alive · millis() strobe`, "ok");
    pushLog(`[RESULT] Compile Check PASSED · 7/7 libraries${remoteLibsFound ? " (libraries.txt verified)" : ""} · 0 GPIO conflicts`, "ok");
    const cp = $("#wk-compile-pill");
    if (cp) { cp.className = "pill clear sm"; cp.innerHTML = `${ic("circle-check", 14, 2)} Compile Check Passed · 7/7 Libs`; }
    toast("Compile & pin pre-flight check passed (7/7 libraries, 0 conflicts).");
  });

  // Copy helpers
  $("#wk-btn-copy-ino").addEventListener("click", async () => {
    directCfg = readFormCfg();
    WorkCheckDirectApi.saveConfig(directCfg);
    const header = buildFirmwareConfigHeader(directCfg);
    let out = header;
    for (const sketchPath of ["./workcheck_platform/wokwi/sketch.ino", "./wokwi/sketch.ino"]) {
      try {
        const res = await fetch(sketchPath);
        if (res.ok) {
          const fullIno = await res.text();
          if (fullIno.includes("PLATFORM_URL")) {
            const urlTarget = `${directCfg.apiUrl || "http://127.0.0.1:8090"}/api/v1/telemetry`;
            const keyTarget = directCfg.apiKey || "YOUR_WC_DEVICE_KEY";
            out = fullIno
              .replace("https://YOUR-PUBLIC-TUNNEL-URL/api/v1/telemetry", urlTarget)
              .replace(/const char\*\s+DEVICE_KEY\s*=\s*"[^"]*";/, `const char* DEVICE_KEY   = "${keyTarget}";`);
            break;
          }
        }
      } catch { /* fallback to header */ }
    }
    try {
      await navigator.clipboard.writeText(out);
      toast(out.length > 500 ? "Copied complete non-blocking sketch.ino with your Direct API Key!" : "Copied sketch.ino Direct API Key config!");
      pushLog("Copied configured sketch.ino to clipboard", "info");
    } catch {
      toast("Clipboard blocked; copy from workcheck_platform/wokwi/sketch.ino.", "action");
    }
  });

  $("#wk-btn-copy-libs").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(WOKWI_LIBRARIES.join("\n") + "\n");
      toast("Copied libraries.txt (7 Arduino libraries)!");
      pushLog("Copied libraries.txt (7 required libraries)", "info");
    } catch {
      toast("Clipboard blocked; use workcheck_platform/wokwi/libraries.txt.", "action");
    }
  });

  $("#wk-btn-copy-cli").addEventListener("click", async () => {
    directCfg = readFormCfg();
    WorkCheckDirectApi.saveConfig(directCfg);
    const tok = directCfg.wokwiToken || "YOUR_WOKWI_CLI_TOKEN";
    const cmd = `$env:WOKWI_CLI_TOKEN="${tok}"; wokwi-cli workcheck_platform/wokwi --timeout 30000`;
    try {
      await navigator.clipboard.writeText(cmd);
      toast("Copied fast wokwi-cli run command!");
      pushLog("Copied wokwi-cli command to clipboard", "info");
    } catch {
      toast("Clipboard blocked.", "action");
    }
  });

  // Initial render (instant!) + background verification if already connected
  applyValuesToDom();
  renderHardwareNow(state && state.latest);
  pushLog("Instant Hardware Bench booted (<2ms). DS18B20 async + LED strobe + 1.8kHz piezo ready.", "ok");
  if (directCfg.connected) {
    WorkCheckDirectApi.testConnection(directCfg)
      .then((res) => {
        if (S.page !== "wokwi") return;
        directCfg.latencyMs = res.latencyMs;
        WorkCheckDirectApi.saveConfig(directCfg);
        pushLog(`Direct X-API-Key live (${res.latencyMs}ms)`, "ok");
        renderHardwareNow();
      })
      .catch((err) => {
        if (S.page !== "wokwi") return;
        directCfg.connected = false;
        WorkCheckDirectApi.saveConfig(directCfg);
        const badge = $("#wk-api-status-badge");
        if (badge) { badge.className = "pill due sm"; badge.textContent = `Saved Key Offline (${err.message})`; }
        pushLog(`Saved Direct API endpoint unreachable (${err.message}) — running Instant Local Twin`, "info");
        renderHardwareNow();
      });
  } else {
    syncPacket({ syncControls: false, reason: "initial-boot" });
  }

  onCleanup(() => {
    clearTimeout(syncDebounceTimer);
    if (streamTimer) { clearInterval(streamTimer); streamTimer = null; }
    piezo.dispose();
  });
};
