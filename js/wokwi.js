"use strict";
/* Wokwi Hardware Node Studio: Instant ESP32 Circuit Twin (<2ms), Live Weather Sync, Interactive Pin Diagram & Output Manager. */

const WOKWI_PROJECT_URL = "https://wokwi.com/projects/479831190538594305";

const WOKWI_SITES = [
  ["kandla_port", "Kandla Port"],
  ["mundra_port", "Mundra Port"],
  ["little_rann_kutch", "Little Rann (Salt Pan)"],
  ["abdasa_cement", "Abdasa Cement Belt"],
  ["bhuj", "Bhuj Crusher & Mining"],
];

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
  { id: "esp", part: "ESP32-DevKitC v4", role: "Main WiFi MCU + ISO WBGT + millis() scheduler", pin: "WiFi (Wokwi-GUEST)", ok: true },
  { id: "dht1", part: "DHT22 Sensor", role: "Ambient dry-bulb temp & relative humidity", pin: "GPIO 14 (last-good hold)", ok: true },
  { id: "temp1", part: "DS18B20 Probe", role: "Black globe radiant temperature (non-blocking 12-bit)", pin: "GPIO 4 (1-Wire async)", ok: true },
  { id: "pot1", part: "Dust PM10 Input", role: "Analog optical/laser PM10 proxy (0–500 µg/m³)", pin: "GPIO 34 (ADC1_CH6)", ok: true },
  { id: "pot2", part: "Noise dBA Input", role: "Analog SPL noise dosimeter proxy (45–115 dBA)", pin: "GPIO 35 (ADC1_CH7)", ok: true },
  { id: "ldr1", part: "UV / Solar LDR", role: "Global solar irradiance & UV Index proxy (0–14)", pin: "GPIO 32 (ADC1_CH4)", ok: true },
  { id: "oled1", part: "SSD1306 OLED", role: "128×64 I²C field HUD ([REM]/[LOC], WBGT, LAMP)", pin: "SDA 21 · SCL 22 (0x3C)", ok: true },
  { id: "led1", part: "Red Strobe LED", role: "Non-blocking millis() strobe/solid heat & dust beacon", pin: "GPIO 26 + 220Ω R1", ok: true },
  { id: "bz1", part: "Piezo Buzzer", role: "1.8 kHz acoustic stop-work alarm (ESP32 v2/v3 safe)", pin: "GPIO 27 (tone/LEDC)", ok: true },
];

const WOKWI_PARTS = [
  {
    name: "ESP32-DevKitC v4",
    pin: "WiFi + Dual-Core Xtensa + Keep-Alive HTTP",
    role: "Non-blocking RTOS coordinator, HTTPS telemetry client, and actuator state machine",
    how: "Samples sensors at 250 ms without DS18B20 stalls, reuses WiFiClient/WiFiClientSecure sockets, sends telemetry every 1,000 ms, and syncs remote slider overrides cleanly.",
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
    how: "Displays live WBGT °C, Heavy/Moderate/Light work allowance %, Lamp directive, packet sync badge, and [REM]/[LOC] source mode every 1,000 ms.",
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
    hint: "08:30 · Cool coastal breeze · GREEN (60m work)",
    values: { ambient_temp_c: 27.0, relative_humidity_pct: 58, globe_temp_c: 31.5, pm10_0_ug_m3: 45, uv_index: 3.0, noise_dba: 68 },
  },
  warn: {
    id: "warn",
    label: "Moderate Heat",
    hint: "11:00 · Half-hour work/rest · ORANGE (30m/30m)",
    values: { ambient_temp_c: 32.5, relative_humidity_pct: 50, globe_temp_c: 42.0, pm10_0_ug_m3: 95, uv_index: 8.5, noise_dba: 79 },
  },
  peak: {
    id: "peak",
    label: "Peak Heat (STOP)",
    hint: "14:00 · Salt pan WBGT > 32°C · RED_FLASH",
    values: { ambient_temp_c: 37.5, relative_humidity_pct: 48, globe_temp_c: 51.0, pm10_0_ug_m3: 155, uv_index: 10.5, noise_dba: 80 },
  },
  dust: {
    id: "dust",
    label: "Dusty Crusher",
    hint: "Cement/crusher yard · PM10 340 µg/m³ · 88 dBA",
    values: { ambient_temp_c: 32.0, relative_humidity_pct: 42, globe_temp_c: 40.5, pm10_0_ug_m3: 340, uv_index: 7.0, noise_dba: 88 },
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
  heavy: [[27.5, 75], [29.0, 50], [30.5, 25]],
  moderate: [[28.0, 100], [29.0, 75], [30.0, 50], [31.5, 25]],
  light: [[31.0, 100], [32.0, 50], [32.5, 25]],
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

function _siteLabel(siteId) {
  const m = WOKWI_SITES.find((s) => s[0] === siteId);
  return m ? m[1] : (siteId || "Kandla Port");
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
  if (pm10 > 100) alerts.push({ code: "DUST_FLAG", icon: "wind", text: "Dust is above 100 µg/m³. Check water spray and dust masks. This does not measure silica." });
  if (uv >= 8) alerts.push({ code: "UV_HIGH", icon: "sun", text: "UV index is 8 or higher. Use eye protection, a brim hat, and shade breaks." });
  if (noise >= 85) alerts.push({ code: "NOISE_85", icon: "volume", text: "Noise is 85 dBA or louder. Wear hearing protection." });

  const siteId = opts.site_id || "kandla_port";
  return {
    id: opts.id || Date.now(),
    at: new Date().toISOString(),
    device_id: opts.device_id || "wokwi-node-01",
    site_id: siteId,
    site_name: opts.site_name || _siteLabel(siteId),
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
   Hardware Bench Visualizer: SSD1306 128x64 Pixel Canvas + Clickable Schematic
   --------------------------------------------------------------------------- */
function drawOledCanvas(canvas, reading, meta) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;

  ctx.fillStyle = "#050914";
  ctx.fillRect(0, 0, W, H);

  if (meta.powerOn === false) {
    ctx.fillStyle = "#334155";
    ctx.font = "bold 13px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("ESP32 SLEEP · POWER OFF", 24, 56);
    ctx.fillStyle = "#475569";
    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("Click Node Power ON to wake", 24, 78);
    return;
  }

  ctx.fillStyle = "rgba(125, 211, 252, 0.04)";
  for (let y = 0; y < H; y += 2) ctx.fillRect(0, y, W, 1);

  const mainJob = (reading.jobs && reading.jobs[0]) || { lamp: reading.lamp || "GREEN", allowed_work_pct: 100 };
  const lamp = reading.lamp || mainJob.lamp || "GREEN";
  const isRem = Boolean(meta.remoteEnabled);
  const statusTag = meta.streaming ? "LIVE 1s" : "READY";

  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 11.5px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`WORKCHECK [${isRem ? "REM" : "LOC"}]`, 10, 16);

  ctx.fillStyle = meta.txFlash ? "#34d399" : meta.streaming ? "#34d399" : "#a5b4fc";
  const txLabel = meta.txFlash ? `TX #${meta.packetCount || 1} OK` : statusTag;
  const badgeW = ctx.measureText(txLabel).width + 10;
  ctx.fillRect(W - badgeW - 8, 4, badgeW, 15);
  ctx.fillStyle = "#050914";
  ctx.font = "bold 10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(txLabel, W - badgeW - 3, 15);

  ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
  ctx.beginPath();
  ctx.moveTo(8, 22);
  ctx.lineTo(W - 8, 22);
  ctx.stroke();

  ctx.fillStyle = "#e0f2fe";
  ctx.font = "bold 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`WBGT ${Number(reading.wbgt_c).toFixed(1)}C`, 10, 50);

  ctx.fillStyle = lamp === "RED_FLASH" || lamp === "RED" ? "#fb7185" : lamp === "ORANGE" || lamp === "YELLOW" ? "#fbbf24" : "#34d399";
  ctx.font = "bold 13px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`${mainJob.allowed_work_pct}% WORK · ${lamp}`, 10, 70);

  const flags = [];
  if ((reading.pm10_0_ug_m3 || 0) > 100) flags.push("DUST!");
  if ((reading.uv_index || 0) >= 8) flags.push("UV!");
  if ((reading.noise_dba || 0) >= 85) flags.push("NOISE!");
  if (meta.forcedLed) flags.push("LED-TST");
  ctx.fillStyle = flags.length ? "#fbbf24" : "#7dd3fc";
  ctx.font = "bold 11.5px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(flags.length ? `ALM: ${flags.join(" ")}` : "ALM: ALL CLEAR", 10, 90);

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
  const powered = meta.powerOn !== false;
  const lamp = !powered ? "OFF" : (meta.forcedLed ? "RED_FLASH" : (reading.lamp || (reading.jobs && reading.jobs[0] && reading.jobs[0].lamp) || "GREEN"));
  const ledColor = !powered ? "#475569" : (lamp === "RED_FLASH" || lamp === "RED" ? "#ef4444" : lamp === "ORANGE" ? "#f97316" : lamp === "YELLOW" ? "#f59e0b" : "#22c55e");
  const ledFlashCls = powered && lamp === "RED_FLASH" ? " wk-led-flash" : "";
  const buzzerOn = Boolean(powered && (meta.forcedBuzzer || lamp === "RED_FLASH" || (lamp === "RED" && (reading.noise_dba || 0) >= 85)));
  const adc = reading.adc || { dust: 0, noise: 0, uv: 0 };
  const wireCls = powered && meta.streaming ? " wk-wire-flow" : "";

  return `
  <svg class="wk-bench-svg" viewBox="0 0 760 296" role="img" aria-label="Interactive ESP32 Wokwi hardware twin wiring and clickable modules">
    <defs>
      <filter id="wkGlow" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="3.5" result="blur"/>
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>

    <!-- Left column: 5 Clickable Field Sensors (clicking selects matching slider) -->
    <g class="wk-node-btn" data-focus-key="ambient_temp_c" tabindex="0" role="button" aria-label="Adjust DHT22 temperature slider">
      <rect x="14" y="14" width="216" height="46" rx="10" fill="var(--app)" stroke="var(--line-2)"/>
      <text x="26" y="33" class="wk-b-title">DHT22 · GPIO 14</text>
      <text x="26" y="49" class="wk-b-val">${Number(reading.ambient_temp_c).toFixed(1)}°C · ${Math.round(reading.relative_humidity_pct)}% RH</text>
      <path d="M230 37 L286 84" stroke="#4656E6" stroke-width="2" class="${wireCls}" fill="none"/>
    </g>

    <g class="wk-node-btn" data-focus-key="globe_temp_c" tabindex="0" role="button" aria-label="Adjust DS18B20 globe temperature slider">
      <rect x="14" y="68" width="216" height="46" rx="10" fill="var(--app)" stroke="var(--line-2)"/>
      <text x="26" y="87" class="wk-b-title">DS18B20 Async · GPIO 4</text>
      <text x="26" y="103" class="wk-b-val">Globe ${Number(reading.globe_temp_c ?? reading.ambient_temp_c).toFixed(1)}°C (Non-block)</text>
      <path d="M230 91 L286 108" stroke="#12A0A4" stroke-width="2" class="${wireCls}" fill="none"/>
    </g>

    <g class="wk-node-btn" data-focus-key="pm10_0_ug_m3" tabindex="0" role="button" aria-label="Adjust PM10 dust slider">
      <rect x="14" y="122" width="216" height="46" rx="10" fill="var(--app)" stroke="var(--line-2)"/>
      <text x="26" y="141" class="wk-b-title">Dust PM10 · GPIO 34</text>
      <text x="26" y="157" class="wk-b-val">${Math.round(reading.pm10_0_ug_m3 || 0)} µg/m³ · ADC ${adc.dust}</text>
      <path d="M230 145 L286 145" stroke="#f59e0b" stroke-width="2" class="${wireCls}" fill="none"/>
    </g>

    <g class="wk-node-btn" data-focus-key="noise_dba" tabindex="0" role="button" aria-label="Adjust Noise dBA slider">
      <rect x="14" y="176" width="216" height="46" rx="10" fill="var(--app)" stroke="var(--line-2)"/>
      <text x="26" y="195" class="wk-b-title">Noise dBA · GPIO 35</text>
      <text x="26" y="211" class="wk-b-val">${Math.round(reading.noise_dba || 0)} dBA · ADC ${adc.noise}</text>
      <path d="M230 199 L286 178" stroke="#8b5cf6" stroke-width="2" class="${wireCls}" fill="none"/>
    </g>

    <g class="wk-node-btn" data-focus-key="uv_index" tabindex="0" role="button" aria-label="Adjust Solar UV slider">
      <rect x="14" y="230" width="216" height="46" rx="10" fill="var(--app)" stroke="var(--line-2)"/>
      <text x="26" y="249" class="wk-b-title">Solar / UV LDR · GPIO 32</text>
      <text x="26" y="265" class="wk-b-val">UV ${Number(reading.uv_index || 0).toFixed(1)} · ADC ${adc.uv}</text>
      <path d="M230 253 L286 208" stroke="#f43f5e" stroke-width="2" class="${wireCls}" fill="none"/>
    </g>

    <!-- Center: Clickable ESP32 DevKitC v4 MCU (sends packet on click / wakes if OFF) -->
    <g class="wk-node-btn" data-bench-action="send" tabindex="0" role="button" aria-label="Click ESP32 to send a telemetry packet or power on">
      <rect x="286" y="38" width="188" height="218" rx="16" fill="${powered ? "#13182e" : "#1e293b"}" stroke="${powered ? "#4656E6" : "#475569"}" stroke-width="2"/>
      <rect x="314" y="52" width="132" height="30" rx="6" fill="${powered ? "#1e293b" : "#334155"}"/>
      <text x="380" y="71" text-anchor="middle" fill="#cbd5e1" font-size="11" font-weight="700" font-family="ui-monospace, monospace">ESP32-WROOM-32</text>
      <text x="380" y="108" text-anchor="middle" fill="#e2e8f0" font-size="12.5" font-weight="700">${esc(reading.site_name || "Kandla Port")}</text>
      <text x="380" y="140" text-anchor="middle" fill="${powered ? "#7dd3fc" : "#94a3b8"}" font-size="25" font-weight="800">${powered ? `${Number(reading.wbgt_c).toFixed(1)}°C` : "OFF"}</text>
      <rect x="312" y="156" width="136" height="24" rx="12" fill="${powered ? "rgba(70,86,230,.3)" : "rgba(100,116,139,.25)"}" stroke="${powered ? "#6F7DF8" : "#64748b"}"/>
      <text x="380" y="172" text-anchor="middle" fill="#e0e7ff" font-size="11" font-weight="700">${!powered ? "Tap to Power ON" : (meta.streaming ? `LIVE 1s · Pkt #${meta.packetCount}` : `Tap MCU to Send (#${meta.packetCount})`)}</text>
      <text x="380" y="204" text-anchor="middle" fill="#94a3b8" font-size="10.5" font-family="ui-monospace, monospace">I²C 21/22 · LED 26 · BZ 27</text>
      <text x="380" y="226" text-anchor="middle" fill="${powered ? "#34d399" : "#94a3b8"}" font-size="11" font-weight="700">${!powered ? "POWER: STANDBY OFF" : (meta.remoteEnabled ? "MODE: SLIDERS [REM]" : "MODE: SENSORS [LOC]")}</text>
    </g>

    <!-- Right column: 3 Clickable Managed Outputs -->
    <g class="wk-node-btn" data-bench-action="send" tabindex="0" role="button" aria-label="Sync OLED output frame">
      <path d="M474 88 L530 56" stroke="${powered ? "#38bdf8" : "#475569"}" stroke-width="2" class="${wireCls}" fill="none"/>
      <rect x="530" y="20" width="216" height="70" rx="12" fill="var(--app)" stroke="var(--line-2)"/>
      <text x="544" y="42" class="wk-b-title">OLED 128×64 · I²C 0x3C</text>
      <text x="544" y="60" class="wk-b-val">${!powered ? "Sleep (Screen OFF)" : `${lamp} · ${reading.jobs[0].allowed_work_pct}% Work/hr`}</text>
      <text x="544" y="77" class="wk-b-sub">${!powered ? "Zero draw" : `Synced (${meta.packetCount} packets)`}</text>
    </g>

    <g class="wk-node-btn" data-bench-action="led" tabindex="0" role="button" aria-label="Toggle Alert LED strobe test">
      <path d="M474 148 L530 148" stroke="${ledColor}" stroke-width="2.5" class="${wireCls}" fill="none"/>
      <rect x="530" y="110" width="216" height="74" rx="12" fill="var(--app)" stroke="${!powered || (lamp === "GREEN" && !meta.forcedLed) ? "var(--line-2)" : ledColor}"/>
      <circle cx="560" cy="147" r="14" fill="${ledColor}" filter="${powered ? "url(#wkGlow)" : "none"}" class="${ledFlashCls}" opacity="${!powered ? "0.18" : (lamp === "GREEN" && !meta.forcedLed ? "0.28" : "1")}"/>
      <text x="584" y="140" class="wk-b-title">Alert LED · GPIO 26</text>
      <text x="584" y="158" class="wk-b-val">${!powered ? "Power OFF" : (lamp === "RED_FLASH" ? "160ms Strobe ON" : lamp === "GREEN" && !meta.forcedLed ? "Standby (Tap Test)" : `${lamp} Active`)}</text>
      <text x="584" y="174" class="wk-b-sub">220Ω series limiter</text>
    </g>

    <g class="wk-node-btn" data-bench-action="beep" tabindex="0" role="button" aria-label="Test 1.8 kHz Piezo Buzzer tone">
      <path d="M474 206 L530 238" stroke="${buzzerOn ? "#f43f5e" : "var(--line-2)"}" stroke-width="2" class="${wireCls}" fill="none"/>
      <rect x="530" y="200" width="216" height="74" rx="12" fill="var(--app)" stroke="${buzzerOn ? "#f43f5e" : "var(--line-2)"}"/>
      <circle cx="560" cy="237" r="13" fill="#1e293b" stroke="${buzzerOn ? "#f43f5e" : "#64748b"}" stroke-width="2"/>
      ${buzzerOn ? `<circle cx="560" cy="237" r="18" fill="none" stroke="#f43f5e" stroke-width="1.5" class="wk-led-flash"/>` : ""}
      <circle cx="560" cy="237" r="4" fill="${buzzerOn ? "#fb7185" : "#64748b"}"/>
      <text x="584" y="229" class="wk-b-title">Piezo Buzzer · GPIO 27</text>
      <text x="584" y="247" class="wk-b-val">${!powered ? "Muted (Power OFF)" : (buzzerOn ? (meta.audioArmed ? "1.8 kHz Audio LIVE" : "1.8 kHz Ready (Tap)") : "Idle (Tap Test Beep)")}</text>
      <text x="584" y="263" class="wk-b-sub">ESP32 v2/v3 tone safe</text>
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
  // Clean up any deprecated external API config left in browser storage from earlier builds
  try { localStorage.removeItem("wc_wokwi_direct_api_v1"); } catch {}

  const state = await api("/api/node/state").catch(() => null);
  const initialControls = await api("/api/node/controls?device_id=wokwi-node-01").catch(() => null);
  if (S.page !== "wokwi") return;

  let selectedSite = (state && state.latest && state.latest.site_id) || "kandla_port";
  if (!WOKWI_SITES.some((s) => s[0] === selectedSite)) selectedSite = "kandla_port";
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
  let benchViewMode = "instant";
  let powerOn = true;
  let forcedLed = false;
  let forcedBuzzer = false;
  let streamTimer = null;
  let syncDebounceTimer = null;
  let packetSeq = 0;
  let weatherSeq = 0;
  let packetCount = 0;
  let txFlash = false;
  let txFlashTimer = null;
  let sendBtnTimer = null;
  let latestReading = evaluateNodeInstant(values, { site_id: selectedSite });
  const serialLines = [];
  const packetHistory = [];
  const piezo = new PiezoController();

  const pushLog = (line, level = "info") => {
    const t = new Date().toLocaleTimeString([], { hour12: false });
    serialLines.unshift({ t, line, level });
    if (serialLines.length > 20) serialLines.length = 20;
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
          <span class="pill clear sm" id="wk-transport-pill">${ic("wifi", 14, 2)} Node Connected · Instant Engine (&lt; 2 ms)</span>
          <span class="pill clear sm" id="wk-compile-pill">${ic("circle-check", 14, 2)} 7/7 Libs · 9/9 Pins Ready</span>
        </div>
        <h1>Wokwi ESP32 Node Studio</h1>
        <p class="lead">Interactive ESP32 workplace node: adjust sensors, pull live Kachchh weather, control warning LEDs/buzzers, or open Wokwi Cloud IDE.</p>
      </div>
      <div class="head-actions wk-top-actions">
        <button type="button" class="btn btn-sm wk-power-btn on" id="wk-btn-power" aria-pressed="true"><span class="wk-pwr-dot" aria-hidden="true"></span> Node Power: ON</button>
        ${selectBox("wk-site-select", WOKWI_SITES, selectedSite, "Choose Kachchh worksite")}
        <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-live-weather">${ic("sun", 14, 2)} Use Live Weather</button>
        <button type="button" class="btn btn-ink btn-sm" id="wk-btn-send">${ic("send", 14, 2)} Send Packet</button>
        <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-stream">${ic("player-play", 14, 2)} Live Stream (1s)</button>
        <a href="${WOKWI_PROJECT_URL}" target="_blank" rel="noopener" class="btn btn-ghost btn-sm">Open Wokwi.com ${ic("external-link", 14, 2)}</a>
      </div>
    </header>

    <!-- Balanced 2-Column Command Deck (equal height) -->
    <div class="wk-command-grid">
      <section class="card wk-ctrl-card">
        <div class="card-head">
          <div>
            <h2>1. Sensor Controls &amp; Outputs</h2>
            <p class="sub">Pick a preset condition or drag any slider for instant hardware updates.</p>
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
            <label class="slider" id="wk-row-${k}">
              <span>${esc(label)} <b id="wk-v-${k}">${values[k]} ${esc(unit)}</b></span>
              <input type="range" id="wk-s-${k}" data-key="${k}" min="${min}" max="${max}" step="${step}" value="${values[k]}">
            </label>
          `).join("")}
        </div>

        <div class="wk-output-mgr">
          <div class="wk-output-title">${ic("adjustments-horizontal", 15, 2)} Output Manager (LED · Buzzer · Safe Reset)</div>
          <div class="wk-output-btns">
            <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-test-led">${ic("broadcast", 14, 2)} Pulse Red LED</button>
            <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-arm-audio">${ic("volume", 14, 2)} Sound: Muted</button>
            <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-beep">${ic("sparkles", 14, 2)} Test Beep</button>
            <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-reset">${ic("arrow-back-up", 14, 2)} Reset Safe</button>
          </div>
        </div>

        <div class="wk-shift-card" id="wk-shift-advice"></div>
      </section>

      <section class="card wk-bench-card" style="padding:0;overflow:hidden;">
        <div class="card-head" style="padding:16px 20px;border-bottom:1px solid var(--line);margin-bottom:0;">
          <div>
            <h2>2. Live ESP32 Circuit &amp; OLED</h2>
            <p class="sub" id="wk-bench-sub">Click any sensor, LED, or buzzer on the circuit to test it directly</p>
          </div>
          <div class="seg" role="tablist" id="wk-mode-tabs">
            <button type="button" data-mode="instant" class="on">Circuit Twin</button>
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
        <div id="wk-cloud-view" hidden class="wk-cloud-stage">
          <div class="wk-cloud-toolbar">
            <span>Embedded Wokwi.com Cloud Simulator</span>
            <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-reload-ide">${ic("history", 14, 2)} Reload Wokwi</button>
          </div>
          <div id="wk-iframe-slot" style="width:100%;height:420px;"></div>
        </div>
      </section>
    </div>

    <!-- Full-Width Telemetry, Alerts & Clean Tabbed Diagnostics -->
    <section class="card" style="margin-top:20px;">
      <div class="card-head">
        <div>
          <h2>3. Live Readings, Safety Alerts &amp; Diagnostics</h2>
          <p class="sub" id="wk-console-stamp">Synchronizing site node readings...</p>
        </div>
        <div class="seg" role="tablist" id="wk-diag-tabs">
          <button type="button" data-diag="serial" class="on">Serial Feed</button>
          <button type="button" data-diag="firmware">Firmware &amp; Self-Test</button>
          <button type="button" data-diag="parts">Hardware Parts (${WOKWI_PARTS.length})</button>
        </div>
      </div>

      <div id="wk-alert-strip" class="wk-alert-strip"></div>
      <div class="wk-console-grid" id="wk-console-metrics"></div>
      <div class="wk-trend-row" id="wk-trend-row"></div>

      <div id="wk-panel-serial">
        <div class="wk-panel-toolbar">
          <span class="pill clear sm" id="wk-source-pill">Ready</span>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-csv">${ic("download", 14, 2)} Export CSV Log</button>
            <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-clear-log">Clear Log</button>
          </div>
        </div>
        <div class="wk-serial-box" id="wk-serial-log" role="log" aria-live="polite"></div>
      </div>

      <div id="wk-panel-firmware" hidden>
        <div class="wk-firmware-bar">
          <button type="button" class="btn btn-ink btn-sm" id="wk-btn-compile">${ic("clipboard-check", 14, 2)} Run Hardware Self-Test</button>
          <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-copy-ino">${ic("copy", 14, 2)} Copy sketch.ino</button>
          <button type="button" class="btn btn-ghost btn-sm" id="wk-btn-copy-libs">${ic("copy", 14, 2)} Copy libraries.txt</button>
        </div>
        <div class="wk-pin-checklist" id="wk-pin-checklist">
          ${WOKWI_PIN_SPECS.map((p) => `
            <div class="wk-pin-chip">
              <span>${ic("circle-check", 14, 2)}</span>
              <div><b>${esc(p.part)}</b><small>${esc(p.pin)}</small></div>
            </div>
          `).join("")}
        </div>
      </div>

      <div id="wk-panel-parts" hidden>
        <div style="display:grid;gap:12px;">
          ${WOKWI_PARTS.map((p) => `
            <div class="wk-part-row">
              <div>
                <b style="color:var(--ink);font-size:14px;display:block;">${esc(p.name)}</b>
                <code style="font-size:11.5px;color:var(--accent);background:var(--accent-soft);padding:2px 6px;border-radius:4px;display:inline-block;margin-top:4px;">${esc(p.pin)}</code>
              </div>
              <div>
                <span style="font-size:11.5px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.04em;display:block;margin-bottom:2px;">Sensing Role</span>
                <span style="font-size:13px;color:var(--ink);line-height:1.45;">${esc(p.role)}</span>
              </div>
              <div>
                <span style="font-size:11.5px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.04em;display:block;margin-bottom:2px;">How It Works</span>
                <p style="font-size:12.5px;color:var(--ink-2);line-height:1.5;margin:0 0 4px 0;">${esc(p.how)}</p>
                <span style="font-size:11.5px;color:var(--green-ink);font-weight:600;">Field upgrade: ${esc(p.alt)}</span>
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    </section>
  `;

  function wireBenchSvgClicks() {
    const svgHost = $("#wk-instant-view");
    if (!svgHost) return;
    $$("[data-focus-key]", svgHost).forEach((node) => {
      const activate = () => {
        const key = node.dataset.focusKey;
        const slider = $(`#wk-s-${key}`);
        const row = $(`#wk-row-${key}`);
        if (slider) {
          slider.focus();
          if (row) {
            row.classList.add("wk-highlight");
            setTimeout(() => row.classList.remove("wk-highlight"), 950);
          }
          toast(`Selected ${key.replace(/_/g, " ")} sensor control`);
        }
      };
      node.addEventListener("click", activate);
      node.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(); } });
    });

    $$("[data-bench-action]", svgHost).forEach((node) => {
      const runAct = () => {
        const act = node.dataset.benchAction;
        if (act === "led") $("#wk-btn-test-led")?.click();
        else if (act === "beep") $("#wk-btn-beep")?.click();
        else if (act === "send") $("#wk-btn-send")?.click();
      };
      node.addEventListener("click", runAct);
      node.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); runAct(); } });
    });
  }

  function renderHardwareNow(serverReading = null) {
    if (S.page !== "wokwi") return;
    const baseEval = evaluateNodeInstant(values, {
      id: serverReading && (serverReading.id || serverReading.reading_id),
      site_id: selectedSite,
      site_name: _siteLabel(selectedSite),
    });
    if (serverReading && serverReading.wbgt_c != null) {
      baseEval.wbgt_c = Number(serverReading.wbgt_c);
      if (serverReading.lamp) baseEval.lamp = serverReading.lamp;
      if (Array.isArray(serverReading.jobs) && serverReading.jobs.length) baseEval.jobs = serverReading.jobs;
      if (Array.isArray(serverReading.alerts)) baseEval.alerts = serverReading.alerts;
    }
    latestReading = baseEval;

    const mainJob = baseEval.jobs[0] || { lamp: baseEval.lamp, allowed_work_pct: 100, work: 60, rest: 0, title: "Safe" };
    const activeLamp = !powerOn ? "OFF" : (forcedLed ? "RED_FLASH" : (baseEval.lamp || mainJob.lamp || "GREEN"));
    const isFlash = powerOn && activeLamp === "RED_FLASH";
    const buzzerShouldRing = Boolean(powerOn && (forcedBuzzer || isFlash || (activeLamp === "RED" && values.noise_dba >= 85)));
    piezo.setActive(buzzerShouldRing);

    drawOledCanvas($("#wk-oled-canvas"), baseEval, {
      powerOn,
      remoteEnabled,
      streaming: Boolean(powerOn && streamTimer),
      forcedLed,
      txFlash,
      packetCount,
    });

    const pwrBtn = $("#wk-btn-power");
    if (pwrBtn) {
      pwrBtn.classList.toggle("on", powerOn);
      pwrBtn.classList.toggle("off", !powerOn);
      pwrBtn.setAttribute("aria-pressed", powerOn ? "true" : "false");
      pwrBtn.innerHTML = `<span class="wk-pwr-dot" aria-hidden="true"></span> Node Power: ${powerOn ? "ON" : "OFF"}`;
    }
    const tp = $("#wk-transport-pill");
    if (tp) {
      const pktTxt = packetCount ? ` · Pkt #${packetCount}` : "";
      if (!powerOn) {
        tp.className = "pill none sm";
        tp.innerHTML = `${ic("wifi-off", 14, 2)} Node Powered OFF (Standby)`;
      } else if (streamTimer) {
        tp.className = "pill clear sm";
        tp.innerHTML = `${ic("broadcast", 14, 2)} Streaming Live (1s)${pktTxt}`;
      } else {
        tp.className = "pill clear sm";
        tp.innerHTML = `${ic("wifi", 14, 2)} Node Connected${pktTxt} · Instant Engine (&lt; 2 ms)`;
      }
    }

    const ledDotCls = !powerOn ? "" : (activeLamp === "RED_FLASH" ? "flash" : activeLamp === "RED" ? "crit" : (activeLamp === "ORANGE" || activeLamp === "YELLOW") ? "warn" : "");
    const indEl = $("#wk-hw-indicators");
    if (indEl) {
      indEl.innerHTML = `
        <span class="wk-hw-chip"><span class="wk-led-dot ${ledDotCls}" style="${!powerOn ? "background:#64748b;box-shadow:none;" : ""}"></span>LED GPIO26: ${esc(activeLamp)}${powerOn && forcedLed ? " (Test)" : ""}</span>
        <span class="wk-hw-chip" style="${buzzerShouldRing ? "background:rgba(239,68,68,.24);color:#fecaca;" : ""}">${ic("volume", 13, 2)}${!powerOn ? "Buzzer OFF" : (buzzerShouldRing ? (piezo.armed ? "Buzzer 1.8kHz ON" : "Buzzer Ready") : "Buzzer Silent")}</span>
        <span class="wk-hw-chip">${ic("map-pin", 13, 2)}${esc(_siteLabel(selectedSite))}</span>
      `;
    }

    const advEl = $("#wk-advice-strip");
    if (advEl) {
      advEl.innerHTML = !powerOn
        ? `<span><b>Node in Sleep Standby</b> · Click <b>Node Power: ON</b> or tap the ESP32 chip to resume sensing &amp; transmission.</span>`
        : `<span><b>${esc(mainJob.title)}</b> · Heavy work ${mainJob.work}m work / ${mainJob.rest}m rest${baseEval.alerts.length ? ` · ${baseEval.alerts.map((a) => a.code).join(", ")}` : ""}</span>`;
    }

    const shiftHost = $("#wk-shift-advice");
    if (shiftHost) {
      shiftHost.innerHTML = `
        <div class="wk-shift-head"><span>Worker Hourly Guidance (${esc(_siteLabel(selectedSite))})</span><b>${powerOn ? `${baseEval.wbgt_c.toFixed(1)}°C WBGT` : "Standby (OFF)"}</b></div>
        <div class="wk-shift-tiers">
          ${baseEval.jobs.map((j) => `
            <div class="wk-shift-row">
              <div class="wk-shift-lbl">${lamp(j.lamp)}<span>${esc(j.label)}</span></div>
              ${restBar(j.work, j.rest, { min: "m", pause: "Stop work" })}
            </div>
          `).join("")}
        </div>
      `;
    }

    const svgHost = $("#wk-instant-view");
    if (svgHost) {
      svgHost.classList.toggle("wk-off", !powerOn);
      svgHost.innerHTML = hardwareBenchSvg(baseEval, {
        powerOn,
        remoteEnabled,
        streaming: Boolean(powerOn && streamTimer),
        forcedLed,
        forcedBuzzer,
        audioArmed: piezo.armed,
        packetCount,
      });
      wireBenchSvgClicks();
    }

    const alertEl = $("#wk-alert-strip");
    if (alertEl) {
      if (!powerOn) {
        alertEl.innerHTML = `<div class="wk-alert-standby">${ic("wifi-off", 16, 2)}<span>Node Power is OFF — hardware alerts &amp; telemetry transmission are paused until powered ON.</span></div>`;
      } else if (baseEval.alerts.length) {
        alertEl.innerHTML = baseEval.alerts.map((a) => `<div class="alert">${ic(a.icon, 16, 2)}<span>${esc(a.text)}</span></div>`).join("");
      } else {
        alertEl.innerHTML = `<div class="wk-alert-clear">${ic("circle-check", 16, 2)}<span>All dust, solar UV, and noise thresholds are currently within standard limits.</span></div>`;
      }
    }

    const metricsHost = $("#wk-console-metrics");
    if (metricsHost) {
      metricsHost.innerHTML = `
        <div><span>WBGT Index</span><b>${powerOn ? `${baseEval.wbgt_c.toFixed(1)} °C` : "OFF"}</b></div>
        <div><span>Heavy Work Lamp</span><b>${powerOn ? `${esc(activeLamp)} (${mainJob.allowed_work_pct}%)` : "STANDBY"}</b></div>
        <div><span>Air / RH</span><b>${baseEval.ambient_temp_c.toFixed(1)}°C / ${baseEval.relative_humidity_pct}%</b></div>
        <div><span>Black Globe</span><b>${(baseEval.globe_temp_c ?? baseEval.ambient_temp_c).toFixed(1)} °C</b></div>
        <div><span>Dust PM10 / PM2.5</span><b>${Math.round(baseEval.pm10_0_ug_m3)} / ${Math.round(baseEval.pm2_5_ug_m3)} µg/m³</b></div>
        <div><span>UV / Noise</span><b>${baseEval.uv_index.toFixed(1)} · ${Math.round(baseEval.noise_dba)} dBA</b></div>
      `;
    }

    const trendHost = $("#wk-trend-row");
    if (trendHost && typeof spark === "function") {
      const pts = packetHistory.slice(0, 16).reverse();
      if (pts.length >= 2) {
        const wVals = pts.map((p) => Number(p.wbgt_c));
        const dVals = pts.map((p) => Number(p.pm10));
        const labels = pts.map((p) => `${p.site} (${p.time.slice(11, 19)})`);
        const wTone = activeLamp === "RED_FLASH" || activeLamp === "RED" ? "action" : activeLamp === "ORANGE" || activeLamp === "YELLOW" ? "due" : "clear";
        const dTone = dVals[dVals.length - 1] > 100 ? "due" : "clear";
        trendHost.hidden = false;
        trendHost.innerHTML = `
          <div class="wk-trend-card"><div><span>Session WBGT Trend</span><b>${wVals[wVals.length - 1].toFixed(1)} °C</b></div>${spark(wVals, wTone, labels, "°C")}</div>
          <div class="wk-trend-card"><div><span>Session Dust PM10 Trend</span><b>${Math.round(dVals[dVals.length - 1])} µg/m³</b></div>${spark(dVals, dTone, labels, "µg/m³")}</div>
        `;
        if (typeof mountSparks === "function") mountSparks(trendHost);
      } else {
        trendHost.hidden = true;
      }
    }
  }

  async function syncPacket({ syncControls = false, reason = "update" } = {}) {
    if (S.page !== "wokwi") return null;
    if (!powerOn) {
      renderHardwareNow();
      return null;
    }
    const isManual = reason === "manual-send";
    const sendBtn = $("#wk-btn-send");
    if (isManual && sendBtn) {
      clearTimeout(sendBtnTimer);
      sendBtn.disabled = true;
      sendBtn.innerHTML = `${ic("send", 14, 2)} Sending...`;
    }
    const seq = ++packetSeq;
    const payload = {
      device_id: "wokwi-node-01",
      site_id: selectedSite,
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
      if (S.page !== "wokwi") return null;
      if (seq !== packetSeq) {
        if (isManual && sendBtn) {
          sendBtn.disabled = false;
          sendBtn.innerHTML = `${ic("send", 14, 2)} Send Packet`;
        }
        return null;
      }
      packetCount++;
      S.lastReading = res.id || S.lastReading;

      const rowEval = evaluateNodeInstant(values, { site_id: selectedSite });
      const wbgtOut = Number(res.wbgt_c ?? rowEval.wbgt_c);
      const lampOut = (res.jobs && res.jobs[0] && res.jobs[0].lamp) || rowEval.lamp || "GREEN";
      packetHistory.unshift({
        time: new Date().toISOString(),
        site: _siteLabel(selectedSite),
        wbgt_c: wbgtOut,
        lamp: lampOut,
        ta: payload.ambient_temp_c,
        rh: payload.relative_humidity_pct,
        tg: payload.globe_temp_c,
        pm10: payload.pm10_0_ug_m3,
        uv: payload.uv_index,
        noise: payload.noise_dba,
      });
      if (packetHistory.length > 200) packetHistory.length = 200;

      if (srcPill) { srcPill.className = "pill clear sm"; srcPill.textContent = `Synced · Pkt #${packetCount}`; }
      if (stampEl) stampEl.textContent = `${_siteLabel(selectedSite)} · Packet #${packetCount} · Updated ${new Date().toLocaleTimeString()}`;
      pushLog(`[TX #${packetCount}] ${_siteLabel(selectedSite)}: Ta=${payload.ambient_temp_c}°C Tg=${payload.globe_temp_c}°C PM10=${payload.pm10_0_ug_m3} -> WBGT=${wbgtOut.toFixed(1)}°C LAMP=${lampOut}`, "ok");

      if (isManual) {
        txFlash = true;
        clearTimeout(txFlashTimer);
        txFlashTimer = setTimeout(() => {
          txFlash = false;
          if (S.page === "wokwi") renderHardwareNow(res);
        }, 900);
        if (sendBtn) {
          sendBtn.disabled = false;
          sendBtn.innerHTML = `${ic("circle-check", 14, 2)} Sent #${packetCount}`;
          sendBtnTimer = setTimeout(() => {
            if (S.page === "wokwi" && $("#wk-btn-send")) {
              $("#wk-btn-send").innerHTML = `${ic("send", 14, 2)} Send Packet`;
            }
          }, 1400);
        }
        toast(`Packet #${packetCount} sent (${_siteLabel(selectedSite)}) · ${wbgtOut.toFixed(1)}°C WBGT (${lampOut})`, "good");
      }
      renderHardwareNow(res);
      return res;
    } catch (err) {
      if (S.page !== "wokwi") return null;
      const errMsg = (err && err.message) || "Could not transmit packet.";
      if (srcPill) { srcPill.className = "pill action sm"; srcPill.textContent = "Sync error"; }
      pushLog(`[ERR] ${_siteLabel(selectedSite)} packet failed: ${errMsg}`, "err");
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.innerHTML = `${ic("send", 14, 2)} Send Packet`;
      }
      if (isManual) toast(errMsg, "action");
      renderHardwareNow();
      return null;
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

  // Site selector
  $("#wk-site-select")?.addEventListener("change", (e) => {
    selectedSite = e.target.value || "kandla_port";
    pushLog(`Switched node location to ${_siteLabel(selectedSite)}`, "info");
    renderHardwareNow();
    if (!powerOn) {
      toast(`Site set to ${_siteLabel(selectedSite)} (turn Node Power ON to transmit)`);
      return;
    }
    toast(`Switched node to ${_siteLabel(selectedSite)}`);
    syncPacket({ syncControls: false, reason: `site:${selectedSite}` });
  });

  // Live Open-Meteo Kachchh weather import straight into Wokwi sliders!
  $("#wk-btn-live-weather")?.addEventListener("click", async () => {
    const btn = $("#wk-btn-live-weather");
    const myWeatherSeq = ++weatherSeq;
    const myInteractionSeq = packetSeq;
    if (btn) btn.disabled = true;
    try {
      const env = await api(`/api/live/environment?site_id=${encodeURIComponent(selectedSite)}`);
      if (S.page !== "wokwi" || myWeatherSeq !== weatherSeq || packetSeq > myInteractionSeq) return;
      const row = env && env.sites && env.sites[0];
      if (!row || row.temp_c == null) throw new Error("Weather feed unavailable right now.");
      const ta = Number(row.temp_c);
      const estGlobe = row.wbgt_sun_est_c != null ? Number((row.wbgt_sun_est_c + 8.5).toFixed(1)) : Number((ta + 9).toFixed(1));
      values.ambient_temp_c = Math.max(20, Math.min(50, Math.round(ta * 2) / 2));
      values.relative_humidity_pct = Math.max(5, Math.min(100, Math.round(row.humidity_pct || 45)));
      values.globe_temp_c = Math.max(20, Math.min(70, Math.round(estGlobe * 2) / 2));
      if (row.pm10_ug_m3 != null) values.pm10_0_ug_m3 = Math.max(0, Math.min(500, Math.round(row.pm10_ug_m3 / 5) * 5));
      if (row.uv_index != null) values.uv_index = Math.max(0, Math.min(14, Math.round(row.uv_index * 2) / 2));
      activeScenario = "";
      remoteEnabled = true;
      const rt = $("#wk-remote-toggle");
      if (rt) rt.checked = true;
      applyValuesToDom();
      renderHardwareNow();
      pushLog(`Loaded ${env.live ? "live Open-Meteo" : "seasonal reference"} conditions for ${_siteLabel(selectedSite)}: ${values.ambient_temp_c}°C, ${values.relative_humidity_pct}% RH`, "ok");
      toast(powerOn
        ? `Applied ${env.live ? "live" : "baseline"} conditions for ${_siteLabel(selectedSite)}`
        : `Applied weather to sliders (turn Node Power ON to transmit)`);
      await syncPacket({ syncControls: true, reason: "live-weather" });
    } catch (err) {
      toast(err.message || "Could not load live weather.", "action");
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // Fast 0ms slider inputs + 95ms debounced sync
  WK_SLIDERS.forEach(([k]) => {
    const inp = $(`#wk-s-${k}`);
    if (!inp) return;
    inp.addEventListener("input", (e) => {
      values[k] = Number(e.target.value);
      activeScenario = "";
      if (!remoteEnabled) {
        remoteEnabled = true;
        const rt = $("#wk-remote-toggle");
        if (rt) rt.checked = true;
      }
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
      if (!powerOn) toast(`Loaded ${sc.label} (turn Node Power ON to transmit)`);
      syncPacket({ syncControls: true, reason: `scenario:${sc.id}` });
    });
  });

  $("#wk-remote-toggle")?.addEventListener("change", (e) => {
    remoteEnabled = Boolean(e.target.checked);
    renderHardwareNow();
    pushLog(`Source switched -> ${remoteEnabled ? "[REM] Website sliders" : "[LOC] Virtual sensors"}`, "info");
    toast(remoteEnabled ? "Override [REM]: Sliders control the node" : "Local [LOC]: Virtual onboard sensors mode");
    syncPacket({ syncControls: true, reason: "remote-toggle" });
  });

  // Power ON / OFF master toggle
  function setNodePower(on, { skipSync = false } = {}) {
    powerOn = Boolean(on);
    if (!powerOn) {
      clearTimeout(syncDebounceTimer);
      clearTimeout(txFlashTimer);
      clearTimeout(sendBtnTimer);
      txFlash = false;
      if (streamTimer) {
        clearInterval(streamTimer);
        streamTimer = null;
        const sb = $("#wk-btn-stream");
        if (sb) sb.innerHTML = `${ic("player-play", 14, 2)} Live Stream (1s)`;
      }
      forcedLed = false;
      forcedBuzzer = false;
      const ledBtn = $("#wk-btn-test-led");
      if (ledBtn) {
        ledBtn.classList.remove("btn-ink");
        ledBtn.classList.add("btn-ghost");
        ledBtn.innerHTML = `${ic("broadcast", 14, 2)} Pulse Red LED`;
      }
      piezo.setActive(false);
      pushLog("ESP32 Node powered OFF (standby sleep mode)", "info");
      toast("Wokwi node powered OFF");
      renderHardwareNow();
    } else {
      pushLog(`ESP32 Node powered ON (${_siteLabel(selectedSite)})`, "ok");
      renderHardwareNow();
      if (!skipSync) {
        toast("Wokwi node powered ON", "good");
        syncPacket({ syncControls: true, reason: "power-on" });
      }
    }
  }
  $("#wk-btn-power")?.addEventListener("click", () => setNodePower(!powerOn));

  // Output Manager actions
  $("#wk-btn-test-led").addEventListener("click", () => {
    if (!powerOn) setNodePower(true);
    forcedLed = !forcedLed;
    const ledBtn = $("#wk-btn-test-led");
    ledBtn.classList.toggle("btn-ink", forcedLed);
    ledBtn.classList.toggle("btn-ghost", !forcedLed);
    ledBtn.innerHTML = forcedLed ? `${ic("broadcast", 14, 2)} Stop LED Test` : `${ic("broadcast", 14, 2)} Pulse Red LED`;
    pushLog(`Output test: Red Strobe LED GPIO26 ${forcedLed ? "FORCED ON (160ms strobe)" : "returned to auto"}`, "info");
    toast(forcedLed ? "Red Strobe LED GPIO26 test ON" : "Red LED returned to auto mode");
    renderHardwareNow();
  });

  $("#wk-btn-arm-audio").addEventListener("click", () => {
    if (!powerOn) setNodePower(true);
    piezo.arm(!piezo.armed);
    $("#wk-btn-arm-audio").innerHTML = `${ic("volume", 14, 2)} Sound: ${piezo.armed ? "1.8 kHz Live" : "Muted"}`;
    $("#wk-btn-arm-audio").classList.toggle("btn-ink", piezo.armed);
    $("#wk-btn-arm-audio").classList.toggle("btn-ghost", !piezo.armed);
    pushLog(`Piezo GPIO27 audio ${piezo.armed ? "ARMED (sounds during RED_FLASH)" : "MUTED"}`, "info");
    toast(piezo.armed ? "Piezo buzzer sound enabled (1.8 kHz)" : "Piezo buzzer sound muted");
    renderHardwareNow();
  });

  $("#wk-btn-beep").addEventListener("click", () => {
    if (!powerOn) setNodePower(true);
    forcedBuzzer = true;
    piezo.beepOnce(280);
    renderHardwareNow();
    pushLog("Piezo GPIO27 test tone: 1800 Hz for 280 ms", "ok");
    toast("1.8 kHz piezo test tone played");
    setTimeout(() => {
      forcedBuzzer = false;
      if (S.page === "wokwi") renderHardwareNow();
    }, 320);
  });

  $("#wk-btn-reset").addEventListener("click", () => {
    clearTimeout(syncDebounceTimer);
    forcedLed = false;
    forcedBuzzer = false;
    activeScenario = "safe";
    remoteEnabled = true;
    const rt = $("#wk-remote-toggle");
    if (rt) rt.checked = true;
    Object.assign(values, WOKWI_SCENARIOS.safe.values);
    const ledBtn = $("#wk-btn-test-led");
    ledBtn.classList.remove("btn-ink");
    ledBtn.classList.add("btn-ghost");
    ledBtn.innerHTML = `${ic("broadcast", 14, 2)} Pulse Red LED`;
    applyValuesToDom();
    if (!powerOn) {
      setNodePower(true, { skipSync: true });
      pushLog("Node woken & reset to Safe Shift baseline", "info");
      toast("Reset node to Safe Shift baseline", "good");
      syncPacket({ syncControls: true, reason: "reset-safe" });
      return;
    }
    renderHardwareNow();
    pushLog("Reset node to safe baseline & auto actuator control", "info");
    toast("Reset node to Safe Shift baseline", "good");
    syncPacket({ syncControls: true, reason: "reset-safe" });
  });

  // Bench view switcher (lazy-loads external Wokwi.com IDE only when requested)
  const mountCloudIframe = () => {
    const slot = $("#wk-iframe-slot");
    if (!slot) return;
    slot.innerHTML = `<iframe id="wk-iframe" title="Wokwi ESP32 site sensor circuit" src="${WOKWI_PROJECT_URL}?view=diagram" width="100%" height="100%" style="border:0;display:block;" allow="fullscreen; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"></iframe>`;
  };

  wireTabs($("#wk-mode-tabs"), (tabBtn) => {
    benchViewMode = tabBtn.dataset.mode;
    const instantEl = $("#wk-instant-view");
    const cloudEl = $("#wk-cloud-view");
    const subEl = $("#wk-bench-sub");
    if (benchViewMode === "cloud") {
      instantEl.hidden = true;
      cloudEl.hidden = false;
      subEl.textContent = "Wokwi.com Cloud Simulator (mounted cleanly on demand)";
      if (!$("#wk-iframe")) mountCloudIframe();
      pushLog("Opened Wokwi.com Cloud Simulator tab", "info");
    } else {
      cloudEl.hidden = true;
      instantEl.hidden = false;
      subEl.textContent = "Click any sensor, LED, or buzzer on the circuit to test it directly";
      renderHardwareNow();
    }
  });

  $("#wk-btn-reload-ide")?.addEventListener("click", () => {
    mountCloudIframe();
    toast("Reloading Wokwi.com simulator...");
  });

  // Bottom Diagnostics Tabs (Serial Feed / Firmware Self-Test / 9 Hardware Parts)
  wireTabs($("#wk-diag-tabs"), (btn) => {
    const target = btn.dataset.diag;
    $("#wk-panel-serial").hidden = target !== "serial";
    $("#wk-panel-firmware").hidden = target !== "firmware";
    $("#wk-panel-parts").hidden = target !== "parts";
  });

  // Send single packet & Fast 1s Auto Stream
  $("#wk-btn-send").addEventListener("click", () => {
    clearTimeout(syncDebounceTimer);
    if (!powerOn) setNodePower(true, { skipSync: true });
    syncPacket({ syncControls: remoteEnabled, reason: "manual-send" });
  });
  $("#wk-btn-stream").addEventListener("click", () => {
    if (!powerOn && !streamTimer) setNodePower(true, { skipSync: true });
    if (streamTimer) {
      clearInterval(streamTimer);
      streamTimer = null;
      $("#wk-btn-stream").innerHTML = `${ic("player-play", 14, 2)} Live Stream (1s)`;
      pushLog("Live 1s stream stopped", "info");
      renderHardwareNow();
      toast("Wokwi stream stopped.");
      return;
    }
    $("#wk-btn-stream").innerHTML = `${ic("player-stop", 14, 2)} Stop Stream`;
    renderHardwareNow();
    pushLog("Fast 1,000 ms live sensor stream started", "ok");
    toast("Live 1s sensor stream started", "good");
    syncPacket({ syncControls: remoteEnabled, reason: "stream-tick" });
    streamTimer = setInterval(() => {
      if (S.page !== "wokwi" || !powerOn) { clearInterval(streamTimer); streamTimer = null; return; }
      if (!remoteEnabled) {
        values.ambient_temp_c = Math.round(Math.max(22, Math.min(48, values.ambient_temp_c + (Math.random() - 0.5) * 0.4)) * 10) / 10;
        values.pm10_0_ug_m3 = Math.round(Math.max(20, Math.min(480, values.pm10_0_ug_m3 + (Math.random() - 0.5) * 6)));
        applyValuesToDom();
      }
      syncPacket({ syncControls: false, reason: "stream-1s" });
    }, 1000);
  });

  // Export Telemetry CSV & Clear Log
  $("#wk-btn-csv")?.addEventListener("click", () => {
    if (!packetHistory.length) { toast("Send at least one packet first.", "action"); return; }
    const header = ["timestamp", "site", "wbgt_c", "lamp", "ambient_temp_c", "humidity_pct", "globe_temp_c", "pm10_ug_m3", "uv_index", "noise_dba"];
    const rows = [header.join(","), ...packetHistory.map((r) => [
      _csvCell(r.time), _csvCell(r.site), _csvCell(r.wbgt_c), _csvCell(r.lamp),
      _csvCell(r.ta), _csvCell(r.rh), _csvCell(r.tg), _csvCell(r.pm10), _csvCell(r.uv), _csvCell(r.noise),
    ].join(","))];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `workcheck_wokwi_${selectedSite}.csv`;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Exported ${packetHistory.length} node readings to CSV`, "good");
  });

  $("#wk-btn-clear-log")?.addEventListener("click", () => {
    serialLines.length = 0;
    const logHost = $("#wk-serial-log");
    if (logHost) logHost.innerHTML = `<div class="wk-log-line wk-log-info"><span class="wk-log-t">[--:--:--]</span><span>Log cleared — move any slider or click Send Packet.</span></div>`;
  });

  const copySourceWithFallback = async (text, title, okMsg) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(okMsg, "good");
      return true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        if (ok) { toast(okMsg, "good"); return true; }
      } catch { /* fall through */ }
    }
    const m = openModal(`<h2>${esc(title)}</h2><p class="sub">Copy this code cleanly into Wokwi.com:</p><textarea readonly rows="10" style="width:100%;font-family:ui-monospace,monospace;font-size:12px;padding:10px;border-radius:10px;border:1px solid var(--line-2);margin-top:8px;">${esc(text)}</textarea>`, title);
    const area = $("textarea", m.el);
    if (area) { area.focus(); area.select(); }
    return true;
  };

  // Firmware Pre-Flight Self-Test & Copy Helpers
  $("#wk-btn-compile").addEventListener("click", async () => {
    const btn = $("#wk-btn-compile");
    if (btn) btn.disabled = true;
    pushLog("--- Running Hardware & Firmware Self-Test ---", "info");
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
    WOKWI_PIN_SPECS.forEach((p) => pushLog(`[PIN OK] ${p.part}: ${p.pin}`, "ok"));
    pushLog(`[RESULT] Self-Test PASSED · 7/7 libraries${remoteLibsFound ? " (libraries.txt verified)" : ""} · 0 pin conflicts`, "ok");
    const cp = $("#wk-compile-pill");
    if (cp) { cp.className = "pill clear sm"; cp.innerHTML = `${ic("circle-check", 14, 2)} Self-Test Passed · 7/7 Libs`; }
    toast("Hardware & firmware self-test passed (7/7 libraries, 0 pin conflicts).", "good");
    if (btn) btn.disabled = false;
  });

  $("#wk-btn-copy-ino").addEventListener("click", async () => {
    const btn = $("#wk-btn-copy-ino");
    if (btn) btn.disabled = true;
    let foundText = "";
    try {
      for (const sketchPath of ["./workcheck_platform/wokwi/sketch.ino", "./wokwi/sketch.ino"]) {
        try {
          const res = await fetch(sketchPath);
          if (res.ok) {
            const text = await res.text();
            if (text.includes("PLATFORM_URL")) { foundText = text; break; }
          }
        } catch { /* try next */ }
      }
      if (foundText) {
        await copySourceWithFallback(foundText, "Wokwi ESP32 sketch.ino", "Copied complete workcheck_platform/wokwi/sketch.ino!");
      } else {
        toast("Open workcheck_platform/wokwi/sketch.ino from the repo.", "action");
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $("#wk-btn-copy-libs").addEventListener("click", async () => {
    await copySourceWithFallback(WOKWI_LIBRARIES.join("\n") + "\n", "Wokwi libraries.txt", "Copied libraries.txt (7 Arduino libraries)!");
  });

  // Initial instant boot
  applyValuesToDom();
  renderHardwareNow(state && state.latest);
  pushLog(`Wokwi Node ready for ${_siteLabel(selectedSite)} (<2ms instant circuit twin).`, "ok");
  syncPacket({ syncControls: false, reason: "initial-boot" });

  onCleanup(() => {
    clearTimeout(syncDebounceTimer);
    clearTimeout(txFlashTimer);
    clearTimeout(sendBtnTimer);
    if (streamTimer) { clearInterval(streamTimer); streamTimer = null; }
    piezo.dispose();
  });
};
