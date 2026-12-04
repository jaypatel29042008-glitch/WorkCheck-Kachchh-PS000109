"use strict";
/* Site monitor: what the sensor node says now, what to do, and three ways to test it. */
const SOURCE_NAMES = { model_replay: "Model replay", browser_simulator: "Test sliders", wokwi_simulated: "Wokwi simulator", device: "Device" };
const sourceLabel = (s) => SOURCE_NAMES[s] || s;
const REPLAY_PLACES = [["kandla_port", "Kandla Port"], ["mundra_port", "Mundra Port"], ["little_rann_kutch", "Little Rann"], ["abdasa_cement", "Abdasa"], ["bhuj", "Bhuj"]];
const WOKWI_URL = "https://wokwi.com/projects/479831190538594305";
const PRESETS = {
  "Cool morning": { ambient_temp_c: 26, relative_humidity_pct: 60, globe_temp_c: 30, pm10_0_ug_m3: 40, uv_index: 2, noise_dba: 70 },
  "Hot afternoon": { ambient_temp_c: 34, relative_humidity_pct: 45, globe_temp_c: 44, pm10_0_ug_m3: 90, uv_index: 9, noise_dba: 78 },
  "Dusty, loud yard": { ambient_temp_c: 31, relative_humidity_pct: 50, globe_temp_c: 38, pm10_0_ug_m3: 260, uv_index: 7, noise_dba: 92 },
};
const SLIDERS = [["ambient_temp_c", "Air temperature", 20, 50, 1, "°C"], ["relative_humidity_pct", "Humidity", 5, 100, 1, "%"], ["globe_temp_c", "Globe temperature", 20, 70, 1, "°C"], ["pm10_0_ug_m3", "Dust (PM10)", 0, 500, 5, "µg/m³"], ["uv_index", "UV index", 0, 14, 0.5, ""], ["noise_dba", "Noise", 40, 120, 1, "dBA"]];

function renderLive(r, stamp) {
  const host = $("#site-live");
  if (!host || !r || !r.jobs || !r.jobs.length) return;
  const main = r.jobs[0];
  const value = (v, unit, digits = 0) => (v === null || v === undefined ? `<b>Not measured</b>` : `<b>${Number(v).toFixed(digits)}<small>${unit}</small></b>`);
  host.innerHTML = `
    <div class="site-top">
      <section class="card gauge-card">
        <div class="card-head"><div><h2>${esc(r.site_name)}</h2><p class="sub">${esc(stamp || "Latest reading")}</p></div><span class="pill none sm" data-tip="${esc(r.wbgt_method)}">${esc(sourceLabel(r.source))}</span></div>
        <div class="gauge-box">${gauge(r.wbgt_c, 340)}<div class="gauge-num"><b>${r.wbgt_c}°</b><span>Heat index (WBGT)</span></div></div>
        <div class="big-call">${lamp(main.lamp)}<div><small class="kicker">${esc(main.label)}</small><h3>${esc(main.title)}</h3><p>${esc(main.text)}</p></div></div>
      </section>
      <section class="col">
        <div class="section-title"><h2>Same weather, different limit</h2><p class="sub">Each hour of work, by type of job.</p></div>
        ${r.jobs.map((j) => `<div class="card job-lamp"><div class="job-lamp-top"><span class="round sm bg-indigo">${ic(j.icon, 17, 2)}</span><div class="job-lamp-name"><b>${esc(j.label)}</b><small>${esc(j.examples)}</small></div><div class="job-lamp-call">${lamp(j.lamp)}<b>${esc(j.title)}</b></div></div>${restBar(j.work, j.rest)}</div>`).join("")}
      </section>
    </div>
    ${r.alerts.length ? `<div class="alerts">${r.alerts.map((a) => `<div class="alert">${ic(a.icon, 18, 2)}${esc(a.text)}</div>`).join("")}</div>` : ""}
    <div class="sensors">
      <div class="sensor">${ic("temperature", 20)}<span>Air</span>${value(r.ambient_temp_c, "°C", 1)}</div>
      <div class="sensor">${ic("droplets", 20)}<span>Humidity</span>${value(r.relative_humidity_pct, "%")}</div>
      <div class="sensor">${ic("wind", 20)}<span>Dust (PM10)</span>${value(r.pm10_0_ug_m3, "µg/m³")}</div>
      <div class="sensor">${ic("sun", 20)}<span>UV index</span>${value(r.uv_index, "", 1)}</div>
      <div class="sensor">${ic("volume", 20)}<span>Noise</span>${value(r.noise_dba, "dBA")}</div>
    </div>`;
}

VIEWS.site = async () => {
  const state = await api("/api/node/state");
  if (S.page !== "site") return;
  S.lastReading = state.latest.id;
  $("#view").innerHTML = `<header class="page-head"><div><h1>Site monitor</h1><p class="lead">What the sensor node reads, and what workers should do this hour.</p></div></header>
    <div id="site-live"></div>
    <section class="card live-strip" id="site-ambient-live" hidden></section>
    <section class="card test-card">
      <div class="card-head"><div><h2>Test it yourself</h2><p class="sub">Every reading is saved in the database and labelled with where it came from.</p></div>
        <div class="seg" role="tablist" id="test-tabs"><button type="button" data-tab="replay" class="on">Replay a real day</button><button type="button" data-tab="sliders">Move the sliders</button><button type="button" data-tab="wokwi">Wokwi device</button></div></div>
      <div id="test-panel"></div>
    </section>`;
  renderLive(state.latest);
  api(`/api/live/environment?site_id=${encodeURIComponent(state.latest.site_id || "kandla_port")}`).then((env) => {
    const box = $("#site-ambient-live");
    const row = env && env.sites && env.sites[0];
    if (!box || !row || row.temp_c == null) return;
    box.hidden = false;
    box.innerHTML = `<div class="card-head"><div><h2>Live Ambient Reference (${esc(row.label || row.site_id)})</h2><p class="sub">${esc(env.provider)} · ${esc(env.method_note)}</p></div><span class="pill ${env.live ? "clear" : "none"} sm">${env.live ? "Live model feed" : "Baseline"}</span></div>
      <div class="live-grid">
        <div><span>Ambient Air</span><b>${Number(row.temp_c).toFixed(1)}°C</b></div>
        <div><span>Humidity</span><b>${Math.round(row.humidity_pct || 0)}%</b></div>
        <div><span>Sun WBGT (est.)</span><b>${row.wbgt_sun_est_c != null ? `${row.wbgt_sun_est_c}°C` : "--"}</b></div>
        <div><span>PM10 / PM2.5</span><b>${row.pm10_ug_m3 != null ? Math.round(row.pm10_ug_m3) : "--"} / ${row.pm25_ug_m3 != null ? Math.round(row.pm25_ug_m3) : "--"} µg/m³</b></div>
        <div><span>UV Index</span><b>${row.uv_index != null ? Number(row.uv_index).toFixed(1) : "--"}</b></div>
      </div>`;
  }).catch(() => { });
  const tabs = { replay: tabReplay, sliders: tabSliders, wokwi: tabWokwi };
  let stopTab = () => { };
  const open = async (key) => {
    stopTab();
    stopTab = (await tabs[key]($("#test-panel"))) || (() => { });
  };
  wireTabs($("#test-tabs"), (b) => open(b.dataset.tab));
  onCleanup(() => stopTab());
  await open("replay");
  // A connected device should appear without pressing anything.
  const poll = setInterval(async () => {
    if (S.page !== "site" || S.replaying) return;
    const next = await api("/api/node/state").catch(() => null);
    if (next && next.latest.id !== S.lastReading) { S.lastReading = next.latest.id; renderLive(next.latest); }
    S.wokwi = next && next.wokwi;
    const dot = $("#wokwi-status");
    if (dot && S.wokwi) dot.innerHTML = wokwiStatus(S.wokwi);
  }, 5000);
  onCleanup(() => clearInterval(poll));
};

async function tabReplay(panel) {
  panel.innerHTML = `<div class="replay-bar">
      ${selectBox("rp-place", REPLAY_PLACES, "kandla_port", "Place")}
      <label class="select"><span class="sr">Date</span><input type="date" id="rp-day" min="2025-01-01" max="2025-12-31" value="2025-05-19"></label>
      <button class="btn btn-ink" id="rp-play" type="button">${ic("player-play", 16, 2)}Play the day</button>
      <span class="sub" id="rp-now"></span>
    </div>
    <div id="rp-chart" class="chart"></div>
    <p class="fine">Model estimate of heat in full sun for that place and date in 2025. Not a measurement. Tap the curve to jump to an hour.</p>`;
  let data = null, timer = null, hour = 12;
  const labels = Array.from({ length: 24 }, (_, h) => (h % 3 === 0 ? `${h}:00` : ""));
  const stop = () => { clearInterval(timer); timer = null; S.replaying = false; const b = $("#rp-play"); if (b) b.innerHTML = `${ic("player-play", 16, 2)}Play the day`; };
  const show = async (h) => {
    hour = h;
    const placeEl = $("#rp-place");
    const dayEl = $("#rp-day");
    if (!panel.isConnected || !placeEl || !dayEl) return;
    const r = await api(`/api/node/replay?location_id=${placeEl.value}&day=${dayEl.value}&hour=${h}`, { method: "POST" });
    if (!panel.isConnected) return;
    S.lastReading = r.id;
    const stamp = `Model replay, ${fmtDate(r.date)}, ${String(h).padStart(2, "0")}:00`;
    renderLive(r, stamp);
    const nowEl = $("#rp-now");
    if (nowEl) nowEl.textContent = `${String(h).padStart(2, "0")}:00, heat index ${r.wbgt_c}°C`;
    draw();
  };
  const draw = () => {
    const host = $("#rp-chart");
    if (!panel.isConnected || !host || !data || !Array.isArray(data.hours) || !data.hours.length) return;
    const pt = data.hours[hour] || data.hours[0];
    lineChart(host, {
      labels, height: 190, yMin: 15, yMax: 40, yTicks: [20, 25, 30, 35, 40], unit: "°C", aria: "Heat index by hour",
      tipTitle: (i) => `${String(i).padStart(2, "0")}:00`,
      series: [{ name: "Heat index", values: data.hours.map((d) => d.wbgt), color: "#4656E6" }],
      onClick: (i) => { stop(); show(i); },
      after: (root, x, y) => {
        const svg = $("svg", root);
        if (svg && pt) svg.insertAdjacentHTML("beforeend", `<circle cx="${x(hour)}" cy="${y(pt.wbgt)}" r="6.5" fill="#fff" stroke="#14182B" stroke-width="3" pointer-events="none"/>`);
      },
    });
  };
  const load = async () => {
    const placeEl = $("#rp-place");
    const dayEl = $("#rp-day");
    if (!panel.isConnected || !placeEl || !dayEl) return;
    const res = await api(`/api/node/day?location_id=${placeEl.value}&day=${dayEl.value}`);
    if (!panel.isConnected) return;
    data = res;
    draw();
  };
  $("#rp-place").addEventListener("change", async () => { stop(); await load(); show(hour); });
  $("#rp-day").addEventListener("change", async () => { stop(); await load(); show(hour); });
  $("#rp-play").addEventListener("click", () => {
    if (timer) return stop();
    S.replaying = true;
    $("#rp-play").innerHTML = `${ic("player-pause", 16, 2)}Pause`;
    let h = hour >= 23 ? 0 : hour;
    show(h);
    timer = setInterval(() => { h += 1; if (!panel.isConnected || h > 23) return stop(); show(h); }, 1100);
  });
  await load();
  return stop;
}

function tabSliders(panel) {
  const values = { ...PRESETS["Hot afternoon"] };
  panel.innerHTML = `<div class="presets">${Object.keys(PRESETS).map((k) => `<button type="button" class="fpill${k === "Hot afternoon" ? " on" : ""}" data-p="${k}">${k}</button>`).join("")}</div>
    <div class="sliders">${SLIDERS.map(([k, t, min, max, step, u]) => `<label class="slider"><span>${t}<b id="v-${k}"></b></span><input type="range" id="s-${k}" min="${min}" max="${max}" step="${step}"></label>`).join("")}</div>
    <p class="fine">Test values typed in by you. Saved with the label "Test sliders".</p>`;
  let timer;
  const sync = () => SLIDERS.forEach(([k, , , , , u]) => { $(`#s-${k}`).value = values[k]; $(`#v-${k}`).textContent = `${values[k]} ${u}`; });
  const send = async () => {
    const r = await api("/api/node/simulate", { method: "POST", body: { ...values, device_id: "browser-node", site_id: "kandla_port" } });
    if (S.page !== "site" || !panel.isConnected) return;
    S.lastReading = r.id;
    renderLive(r, "Test values from the sliders");
  };
  SLIDERS.forEach(([k]) => $(`#s-${k}`).addEventListener("input", (e) => {
    values[k] = Number(e.target.value);
    sync();
    $$(".presets .fpill").forEach((b) => b.classList.remove("on"));
    clearTimeout(timer);
    timer = setTimeout(send, 300);
  }));
  $$(".presets .fpill", panel).forEach((b) => b.addEventListener("click", () => {
    Object.assign(values, PRESETS[b.dataset.p]);
    $$(".presets .fpill").forEach((x) => x.classList.toggle("on", x === b));
    sync(); send();
  }));
  sync();
  send();
  return () => clearTimeout(timer);
}

function wokwiStatus(w) {
  if (w && w.connected) return `<span class="pill clear">${ic("wifi", 14, 2)}Connected, last reading ${w.last_seen_seconds}s ago</span>`;
  if (w && w.last_seen_seconds !== null && w.last_seen_seconds !== undefined) return `<span class="pill due">${ic("wifi-off", 14, 2)}Last reading ${Math.round(w.last_seen_seconds / 60)} min ago</span>`;
  return `<span class="pill none">${ic("wifi-off", 14, 2)}Waiting for a device</span>`;
}

let wokwiStreamTimer = null;

async function sendWokwiSimulatedPacket(ctrlOverride = null) {
  const directApi = window.WorkCheckDirectApi;
  const directCfg = directApi ? directApi.loadConfig() : null;
  let c = ctrlOverride;
  if (!c) {
    if (directCfg && directCfg.connected) {
      const r = await directApi.request(directCfg, `/api/v1/controls?device_id=${encodeURIComponent(directCfg.deviceId || "wokwi-node-01")}`, "GET").catch(() => null);
      c = r && r.data && r.data.controls ? r.data.controls : null;
    } else {
      c = await api("/api/node/controls?device_id=wokwi-node-01").catch(() => null);
    }
  }
  const useRemote = Boolean(c && c.enabled && c.values);
  const v = useRemote ? c.values : {};
  const tAir = useRemote ? Number(v.ambient_temp_c) : 35.0 + Math.sin(Date.now() / 15000) * 2.5 + (Math.random() - 0.5) * 0.4;
  const rh = useRemote ? Number(v.relative_humidity_pct) : Math.max(25, Math.min(75, 45.0 - (tAir - 35) * 1.5 + (Math.random() - 0.5) * 2));
  const tGlobe = useRemote ? Number(v.globe_temp_c) : tAir + 12.0 + Math.cos(Date.now() / 20000) * 2.0 + (Math.random() - 0.5) * 0.5;
  const pm10 = useRemote ? Number(v.pm10_0_ug_m3) : Math.max(60, 135.0 + Math.sin(Date.now() / 10000) * 35.0 + (Math.random() - 0.5) * 8);
  const pm25 = pm10 * 0.42;
  const uv = useRemote ? Number(v.uv_index) : Math.max(1, 8.8 + (Math.random() - 0.5) * 0.6);
  const noise = useRemote && v.noise_dba != null ? Number(v.noise_dba) : Math.max(65, 82.0 + Math.sin(Date.now() / 8000) * 7.0 + (Math.random() - 0.5) * 3);

  const payload = {
    device_id: (directCfg && directCfg.deviceId) || "wokwi-node-01",
    site_id: (directCfg && directCfg.siteId) || "kandla_port",
    source: "wokwi_simulated",
    ambient_temp_c: Math.round(tAir * 10) / 10,
    relative_humidity_pct: Math.round(rh),
    globe_temp_c: Math.round(tGlobe * 10) / 10,
    pm10_0_ug_m3: Math.round(pm10 * 10) / 10,
    pm2_5_ug_m3: Math.round(pm25 * 10) / 10,
    uv_index: Math.round(uv * 10) / 10,
    noise_dba: Math.round(noise * 10) / 10,
    remote_rev: useRemote ? (c.rev || 1) : 0,
  };

  try {
    if (directCfg && directCfg.connected) {
      const tRes = await directApi.sendTelemetry(directCfg, payload);
      const view = {
        ...payload,
        id: tRes.data.reading_id || Date.now(),
        site_name: (tRes.data.site_name || "Kandla Port"),
        wbgt_c: tRes.data.wbgt_c,
        wbgt_method: tRes.data.wbgt_method || "Direct X-API-Key telemetry",
        jobs: tRes.data.jobs || [],
        alerts: tRes.data.alerts || [],
      };
      S.lastReading = view.id;
      if ($("#site-live") && view.jobs.length) renderLive(view, `Direct X-API-Key (${tRes.latencyMs} ms)`);
      const dot = $("#wokwi-status");
      if (dot) dot.innerHTML = `<span class="pill clear">${ic("key", 14, 2)}Direct API Key synced (${tRes.latencyMs} ms)</span>`;
      return view;
    }
    const r = await api("/api/node/simulate", { method: "POST", body: payload });
    S.lastReading = r.id;
    if ($("#site-live")) renderLive(r, useRemote ? "Simulated Wokwi node (using slider controls)" : "Simulated ESP32 packet");
    const next = await api("/api/node/state").catch(() => null);
    const dot = $("#wokwi-status");
    if (dot && next && next.wokwi) dot.innerHTML = wokwiStatus(next.wokwi);
    return r;
  } catch (err) {
    if ($("#site-live")) toast(err.message || "Could not send simulated packet.", "action");
    return null;
  }
}

async function tabWokwi(panel) {
  const state = await api("/api/node/state");
  if (!panel.isConnected) return;
  const directApi = window.WorkCheckDirectApi;
  const directCfg = directApi ? directApi.loadConfig() : null;

  panel.innerHTML = `<div class="wokwi">
    <div class="wokwi-side">
      <div id="wokwi-status">${directCfg && directCfg.connected ? `<span class="pill clear">${ic("key", 14, 2)}Direct X-API-Key active (${directCfg.latencyMs ?? "--"} ms)</span>` : wokwiStatus(state.wokwi)}</div>
      <p class="sub">The site node simulation runs on an ESP32 with air temp, humidity, black globe, dust (PM10/2.5), noise, and UV sensors, driving an OLED display and alert lamp.</p>
      <div style="display:flex;flex-direction:column;gap:8px;width:100%">
        <a class="btn btn-ink" href="#/wokwi" style="justify-content:center">${ic("cpu", 16, 2)} Open Wokwi Node Studio</a>
        <button class="btn btn-ghost" id="btn-stream-wokwi" type="button" style="justify-content:center">
          ${wokwiStreamTimer ? `${ic("player-stop", 16, 2)} Stop Live Stream` : `${ic("player-play", 16, 2)} Quick Stream (1s)`}
        </button>
      </div>
    </div>
    <ol class="steps">
      <li>
        <b>Instant ESP32 Hardware Bench (0 ms)</b>
        <span>Open the <b>Wokwi node</b> studio tab for the zero-lag interactive OLED canvas, live output LED/buzzer manager, and firmware compile verifier.</span>
      </li>
      <li>
        <b>Quick Stream to this Site Monitor</b>
        <span>Click <b>"Quick Stream (1s)"</b> to send high-speed packets and watch the WBGT dial, dust alarm, and supervisor rest directives update every second.</span>
      </li>
      <li>
        <b>Direct API Key Connection</b>
        <span>Configure your endpoint URL + <code>X-API-Key</code> inside <b>Wokwi node</b> to bypass queues and sync sliders/telemetry directly over <code>/api/v1/*</code>.</span>
      </li>
    </ol>
  </div>
  <div class="device-controls" id="device-controls"></div>`;

  const btnStream = $("#btn-stream-wokwi");
  if (btnStream) {
    btnStream.addEventListener("click", async () => {
      if (wokwiStreamTimer) {
        clearInterval(wokwiStreamTimer);
        wokwiStreamTimer = null;
        btnStream.innerHTML = `${ic("player-play", 16, 2)} Quick Stream (1s)`;
        toast("Simulated stream stopped.");
      } else {
        toast("Streaming fast ESP32 telemetry (1s cadence)...");
        await sendWokwiSimulatedPacket();
        if (!panel.isConnected) return;
        btnStream.innerHTML = `${ic("player-stop", 16, 2)} Stop Live Stream`;
        wokwiStreamTimer = setInterval(sendWokwiSimulatedPacket, 1000);
      }
    });
  }

  const stopControls = await mountDeviceControls($("#device-controls", panel));

  return () => {
    stopControls();
    if (wokwiStreamTimer) {
      clearInterval(wokwiStreamTimer);
      wokwiStreamTimer = null;
    }
  };
}

/* Website to device: sliders here set test values, the Wokwi device picks them up, uses them, and reports back. */
const CONTROL_SLIDERS = [["ambient_temp_c", "Air temperature", 20, 50, 0.5, "°C"], ["relative_humidity_pct", "Humidity", 5, 100, 1, "%"], ["globe_temp_c", "Globe temperature", 20, 70, 0.5, "°C"], ["pm10_0_ug_m3", "Dust (PM10)", 0, 500, 5, "µg/m³"], ["uv_index", "UV index", 0, 14, 0.5, ""], ["noise_dba", "Noise level", 40, 120, 1, "dBA"]];

function controlStatus(c) {
  if (!c.enabled) return `<span class="pill none">${ic("hand-stop", 14, 2)}Off. The device uses its own sensors</span>`;
  if (c.confirmed) return `<span class="pill clear">${ic("circle-check", 14, 2)}Device is using these values, confirmed ${c.confirmed_seconds}s ago</span>`;
  if (c.device_online) return `<span class="pill due">${ic("broadcast", 14, 2)}Sent. Waiting for the device to pick them up</span>`;
  return `<span class="pill none">${ic("wifi-off", 14, 2)}Saved. Waiting for Wokwi node sync</span>`;
}

async function mountDeviceControls(host, opts = {}) {
  if (!host) return () => { };
  let c = await api("/api/node/controls");
  if (!host.isConnected) return () => { };
  const values = { noise_dba: 78, ...c.values };
  let enabled = c.enabled, timer, lastReading = S.lastReading;
  host.innerHTML = `<div class="card-head"><div><h2>Control the device from here</h2><p class="sub">Move a slider or flip On to drive the Wokwi simulation (OLED screen, alert lamp, buzzer, and telemetry feed) live.</p></div>
      <div class="yn" role="radiogroup" aria-label="Website control"><button type="button" role="radio" id="ctl-on" data-v="1">On</button><button type="button" role="radio" id="ctl-off" data-v="0">Off</button></div></div>
    <div id="ctl-status" class="ctl-status"></div>
    <div class="sliders" id="ctl-sliders">${CONTROL_SLIDERS.map(([k, t, min, max, step]) => `<label class="slider"><span>${t}<b id="cv-${k}"></b></span><input type="range" id="c-${k}" min="${min}" max="${max}" step="${step}"></label>`).join("")}</div>`;
  const draw = () => {
    $("#ctl-on", host).className = enabled ? "on yes" : "";
    $("#ctl-off", host).className = enabled ? "" : "on no";
    $("#ctl-on", host).setAttribute("aria-checked", enabled); $("#ctl-off", host).setAttribute("aria-checked", !enabled);
    $("#ctl-sliders", host).classList.toggle("off", !enabled);
    CONTROL_SLIDERS.forEach(([k, , , , , u]) => { $(`#c-${k}`, host).value = values[k]; $(`#c-${k}`, host).disabled = !enabled; $(`#cv-${k}`, host).textContent = `${values[k]} ${u}`; });
    $("#ctl-status", host).innerHTML = controlStatus(c);
  };
  const send = async (meta = { userAction: true }) => {
    try {
      c = await api("/api/node/controls", { method: "POST", body: { enabled, ...values } });
      if (!host.isConnected) return;
      draw();
      if (typeof opts.onControlsUpdated === "function") await opts.onControlsUpdated(c, meta);
    } catch (err) {
      toast(err.message, "action");
    }
  };
  CONTROL_SLIDERS.forEach(([k]) => $(`#c-${k}`, host).addEventListener("input", (e) => {
    values[k] = Number(e.target.value);
    $(`#cv-${k}`, host).textContent = `${values[k]} ${CONTROL_SLIDERS.find((x) => x[0] === k)[5]}`;
    if (typeof opts.onSliderInput === "function") opts.onSliderInput({ enabled, ...values }, c);
    clearTimeout(timer);
    timer = setTimeout(() => send({ userAction: true, reason: "slider" }), 220);
  }));
  $("#ctl-on", host).addEventListener("click", () => { enabled = true; draw(); send({ userAction: true, reason: "toggle_on" }); });
  $("#ctl-off", host).addEventListener("click", () => { enabled = false; draw(); send({ userAction: true, reason: "toggle_off" }); });
  draw();
  if (typeof opts.onControlsUpdated === "function") opts.onControlsUpdated(c, { userAction: false, reason: "init" });
  const syncStatusFromServer = (next) => {
    if (!next || !host.isConnected) return;
    c = next;
    const ctlEl = $("#ctl-status", host);
    if (ctlEl) ctlEl.innerHTML = controlStatus(c);
  };
  // Every 2 seconds: has the device confirmed, and has it sent a new reading to show above?
  const poll = setInterval(async () => {
    if (!host.isConnected) return;
    const [next, state] = await Promise.all([api("/api/node/controls").catch(() => null), api("/api/node/state").catch(() => null)]);
    if (!host.isConnected) return;
    syncStatusFromServer(next);
    if (state && state.latest && state.latest.id !== lastReading) {
      lastReading = state.latest.id; S.lastReading = lastReading;
      if ($("#site-live")) renderLive(state.latest, state.latest.source === "wokwi_simulated" ? "Sent by the Wokwi device" : undefined);
      const dot = $("#wokwi-status"); if (dot) dot.innerHTML = wokwiStatus(state.wokwi);
      if (typeof opts.onNodeState === "function") opts.onNodeState(state);
    }
  }, 2000);
  const stop = () => { clearInterval(poll); clearTimeout(timer); };
  stop.getState = () => ({ enabled, values: { ...values }, controls: c });
  stop.applyStatus = (next) => syncStatusFromServer(next);
  stop.setPreset = async (nextValues, shouldEnable = true) => {
    Object.keys(values).forEach((k) => {
      if (nextValues[k] !== undefined) values[k] = Number(nextValues[k]);
    });
    enabled = Boolean(shouldEnable);
    draw();
    await send({ userAction: false, reason: "preset" });
  };
  return stop;
}
