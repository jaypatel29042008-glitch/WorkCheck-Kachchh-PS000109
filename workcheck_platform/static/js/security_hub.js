"use strict";
/* Account Security Hub: Email verification, Mobile OTP linking, Google Account linking,
   RFC-6238 Authenticator App (QR TOTP), Backup Recovery Codes, Active Sessions, Preferences & Cloud/Domain Helper. */

const APPS_SCRIPT_SNIPPET = `function doPost(e) {
  var props = PropertiesService.getScriptProperties();
  var out = function(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  var sha = function(s) {
    return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
      .map(function(b) { return ((b + 256) % 256).toString(16).padStart(2, "0"); }).join("");
  };
  try {
    var d = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var now = Date.now();
    if (d.action === "send_otp") {
      var ch = d.channel === "sms" ? "sms" : "email";
      var tgt = ch === "email" ? String(d.target || "").trim().toLowerCase() : String(d.target || "").replace(/\\D/g, "").slice(-10);
      var cdKey = "cd_" + sha(ch + ":" + tgt);
      var prev = Number(props.getProperty(cdKey) || "0");
      if (now - prev < 30000) return out({ ok: false, status: 429, error: "Wait " + Math.ceil((30000 - (now - prev)) / 1000) + "s before resending OTP." });
      var code = String(Math.floor(100000 + Math.random() * 900000));
      var cid = Utilities.getUuid();
      props.setProperty("otp_" + cid, JSON.stringify({ target: tgt, channel: ch, hash: sha(cid + ":" + code), attempts: 0, exp: now + 600000 }));
      props.setProperty(cdKey, String(now));
      if (ch === "email") {
        GmailApp.sendEmail(tgt, "WorkCheck Kachchh OTP Code", "Your 6-digit verification code is: " + code + "\\n\\nValid for 10 minutes. Do not share it.");
      } else {
        var toE164 = "+91" + tgt;
        var msg = "WorkCheck Kachchh OTP: " + code + " (valid 10 min). Never share this code.";
        var tbKey = String(props.getProperty("TEXTBEE_API_KEY") || "").trim();
        var tbDev = String(props.getProperty("TEXTBEE_DEVICE_ID") || "").trim();
        var hsKey = String(props.getProperty("HTTPSMS_API_KEY") || "").trim();
        var hsFromRaw = String(props.getProperty("HTTPSMS_FROM") || "").trim();
        var hook = String(props.getProperty("SMS_WEBHOOK_URL") || "").trim();
        var smsResp = null;
        if (tbKey && tbDev) {
          smsResp = UrlFetchApp.fetch("https://api.textbee.dev/api/v1/gateway/send-sms", { method: "post", contentType: "application/json", headers: { "x-api-key": tbKey }, payload: JSON.stringify({ deviceId: tbDev, recipients: [toE164], message: msg }), muteHttpExceptions: true });
        } else if (hsKey && hsFromRaw) {
          var hsDig = hsFromRaw.replace(/\\D/g, "");
          var hsFrom = hsFromRaw.indexOf("+") === 0 ? hsFromRaw : (hsDig.length === 12 && hsDig.indexOf("91") === 0 ? "+" + hsDig : "+91" + hsDig.slice(-10));
          smsResp = UrlFetchApp.fetch("https://api.httpsms.com/v1/messages/send", { method: "post", contentType: "application/json", headers: { "x-api-key": hsKey, Accept: "application/json" }, payload: JSON.stringify({ from: hsFrom, to: toE164, content: msg }), muteHttpExceptions: true });
        } else if (hook) {
          smsResp = UrlFetchApp.fetch(hook, { method: "post", contentType: "application/json", payload: JSON.stringify({ to: toE164, phone: tgt, code: code, message: msg }), muteHttpExceptions: true });
        } else {
          return out({ ok: false, status: 503, error: "Add TEXTBEE_API_KEY + TEXTBEE_DEVICE_ID (or HTTPSMS_API_KEY + HTTPSMS_FROM) in Script Properties." });
        }
        if (smsResp.getResponseCode() < 200 || smsResp.getResponseCode() >= 300) return out({ ok: false, status: 502, error: "SMS gateway HTTP " + smsResp.getResponseCode() });
      }
      return out({ ok: true, challenge_id: cid, channel: ch, expires_in_seconds: 600 });
    }
    if (d.action === "verify_otp") {
      var k = "otp_" + String(d.challenge_id || "");
      var raw = props.getProperty(k);
      if (!raw) return out({ ok: false, status: 400, error: "OTP expired or not found." });
      var r = JSON.parse(raw);
      if (now > r.exp || r.attempts >= 5) { props.deleteProperty(k); return out({ ok: false, status: 400, error: "OTP expired. Request a new code." }); }
      if (sha(d.challenge_id + ":" + String(d.code || "").trim()) !== r.hash) { r.attempts += 1; props.setProperty(k, JSON.stringify(r)); return out({ ok: false, status: 401, error: "Wrong OTP code." }); }
      props.deleteProperty(k);
      return out({ ok: true });
    }
    return out({ ok: false, status: 400, error: "Invalid action." });
  } catch (err) { return out({ ok: false, status: 500, error: String(err) }); }
}`;

function otpStatusBanner(res, label = "Verification code sent") {
  if (!res || !res.challenge_id) return "";
  const isSms = res.channel === "sms";
  const tgt = res.masked_target || (isSms ? "your mobile" : "your email");
  const isSbx = res.delivery_channel === "sandbox_inbox" || res.delivery_channel === "demo_preview";
  return `<div class="otp-status-banner" role="status">
    <span class="round sm bg-green t-green">${ic(isSms ? "phone" : "mail", 16, 2)}</span>
    <div>
      <b>${esc(isSbx ? `${label} (Sandbox preview)` : `${label} via ${isSms ? "SMS" : "Email"}`)}</b>
      <small>${isSbx
        ? `Preview code for <b>${esc(tgt)}</b> opened at bottom-right. <button type="button" class="link-inline" data-open-gw="1">Connect real ${isSms ? "Textbee SIM SMS" : "Gmail OTP"} &rarr;</button>`
        : `Sent to <b>${esc(tgt)}</b>. Check your ${isSms ? "SMS messages" : "inbox or spam folder"}. Never share your code.`}</small>
    </div>
  </div>`;
}

const _sbxInbox = [];
function _renderSandboxTray() {
  let root = $("#sbx-tray-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "sbx-tray-root";
    document.body.appendChild(root);
  }
  const active = _sbxInbox.filter((m) => !m.dismissed);
  const count = _sbxInbox.length;
  root.innerHTML = `
    <div class="sbx-notif-stack" aria-live="polite">
      ${active.map((m) => `
        <div class="sbx-notif" data-sbx-id="${m.id}">
          <div class="sbx-notif-head">
            <span>${ic(m.channel === "sms" ? "phone" : "mail", 14, 2)} <b>${m.channel === "sms" ? "Messages · Sandbox SMS" : "Inbox · Sandbox Email"}</b></span>
            <button type="button" class="icon-btn" data-sbx-close="${m.id}" aria-label="Dismiss notification">${ic("x", 14)}</button>
          </div>
          <p class="sbx-notif-msg">WorkCheck Kachchh OTP for <b>${esc(m.target)}</b>:</p>
          <div class="sbx-notif-code-row">
            <code class="sbx-notif-code">${esc(m.code)}</code>
            <button type="button" class="btn btn-ink btn-sm" data-sbx-copy="${esc(m.code)}">${ic("copy", 13, 2)} Copy OTP</button>
          </div>
          <small>Valid 10 min &bull; Built-in demo delivery</small>
        </div>`).join("")}
    </div>
    ${count && !active.length ? `<button type="button" class="btn btn-ghost btn-sm sbx-inbox-fab" id="sbx-reopen">${ic("bell-ringing", 14, 2)} Sandbox OTP Inbox (${count})</button>` : ""}`;

  $$("[data-sbx-close]", root).forEach((b) => b.addEventListener("click", () => {
    const item = _sbxInbox.find((x) => x.id === Number(b.dataset.sbxClose));
    if (item) item.dismissed = true;
    _renderSandboxTray();
  }));
  $$("[data-sbx-copy]", root).forEach((b) => b.addEventListener("click", () => copyText(b.dataset.sbxCopy)));
  const reopen = $("#sbx-reopen", root);
  if (reopen) reopen.addEventListener("click", () => { _sbxInbox.forEach((x) => { x.dismissed = false; }); _renderSandboxTray(); });
}

function pushSandboxOtpNotice(res) {
  const code = res && (res.sandbox_code || res.preview_code);
  if (!code) return;
  _sbxInbox.forEach((x) => { x.dismissed = true; });
  _sbxInbox.unshift({
    id: Date.now() + Math.random(),
    channel: res.channel === "sms" ? "sms" : "email",
    target: res.masked_target || "",
    code: String(code),
    dismissed: false,
  });
  if (_sbxInbox.length > 5) _sbxInbox.length = 5;
  _renderSandboxTray();
}

function clearSandboxInbox() {
  _sbxInbox.length = 0;
  const root = $("#sbx-tray-root");
  if (root) root.innerHTML = "";
}

function openGatewayModal(onSaved) {
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem("wc_gateway_config") || "{}"); } catch { /* ignore */ }
  const cur = { ...(window.WORKCHECK_GATEWAY_CONFIG || {}), ...stored };
  let tab = cur.emailjsPublicKey && !cur.appsScriptUrl ? "emailjs" : "apps";

  const m = openModal(`<div class="sec-modal"></div>`, "Connect Live Email & SMS OTP");
  const drawGw = () => {
    m.el.innerHTML = `<button class="icon-btn dialog-x" type="button" aria-label="Close">${ic("x")}</button>
      <div style="padding-right:42px;margin-bottom:10px">
        <h2 style="margin-bottom:3px">Connect Real Email &amp; SMS OTP</h2>
        <p class="sub">Static GitHub Pages uses your connected free delivery gateway so real 6-digit OTPs arrive in your inbox or phone without exposing codes on screen.</p>
      </div>
      <div class="seg sec-tabs" role="tablist">
        <button type="button" data-gw-tab="apps" class="${tab === "apps" ? "on" : ""}">Gmail Apps Script (Free)</button>
        <button type="button" data-gw-tab="emailjs" class="${tab === "emailjs" ? "on" : ""}">EmailJS</button>
        <button type="button" data-gw-tab="sms" class="${tab === "sms" ? "on" : ""}">SMS / Backend URL</button>
      </div>
      <form id="gw-form" class="sec-stack" novalidate>
        ${tab === "apps" ? `
          <div class="sec-box">
            <b>Step 1 — Deploy 1-File Google Apps Script (₹0 Free Forever)</b>
            <ol style="margin:6px 0 8px 18px;font-size:12.5px;color:var(--ink-2);line-height:1.5">
              <li>Open <a href="https://script.google.com/" target="_blank" rel="noopener">script.google.com</a> &rarr; <b>New Project</b> and paste the script below.</li>
              <li>Click <b>Deploy &rarr; New deployment &rarr; Web app</b> &bull; Execute as: <b>Me</b> &bull; Who has access: <b>Anyone</b>.</li>
              <li>Paste the Web App <code>/exec</code> URL below. OTPs are generated, emailed from Gmail, and verified directly on Google servers.</li>
            </ol>
            <div style="display:flex;gap:8px;margin-bottom:8px">
              <button type="button" class="btn btn-ghost btn-sm" id="gw-copy-gs">${ic("copy", 14, 2)} Copy Apps Script (Code.gs)</button>
            </div>
            <label class="field" style="margin-bottom:8px"><span>Google Apps Script Web App URL</span>
              <input id="gw-apps-url" type="url" value="${esc(cur.appsScriptUrl || "")}" placeholder="https://script.google.com/macros/s/.../exec">
            </label>
            <label class="sec-check"><input type="checkbox" id="gw-apps-sms"${cur.appsScriptSmsEnabled ? " checked" : ""}><span>Also forward real +91 SMS OTP via Apps Script (add <code>TEXTBEE_API_KEY</code> + <code>TEXTBEE_DEVICE_ID</code> in Script Properties)</span></label>
          </div>
        ` : tab === "emailjs" ? `
          <div class="sec-box">
            <b>EmailJS Direct Delivery (200 free emails/mo)</b>
            <p class="sub" style="margin:4px 0 8px">Include <code>{{to_email}}</code> and <code>{{otp_code}}</code> in your EmailJS template.</p>
            <div class="sec-stack">
              <input id="gw-ejs-svc" type="text" value="${esc(cur.emailjsServiceId || "")}" placeholder="EmailJS Service ID (e.g. service_xxx)">
              <input id="gw-ejs-tpl" type="text" value="${esc(cur.emailjsTemplateId || "")}" placeholder="EmailJS Template ID (e.g. template_xxx)">
              <input id="gw-ejs-pub" type="text" value="${esc(cur.emailjsPublicKey || "")}" placeholder="EmailJS Public Key">
            </div>
          </div>
        ` : `
          <div class="sec-box">
            <b>SMS Gateway Webhook &amp; Live FastAPI Backend</b>
            <p class="sub" style="margin:4px 0 8px">Connect a CORS-enabled Cloudflare Worker (<code>*.workers.dev</code>) wrapping Fast2SMS / MSG91 / Twilio, or point to your deployed FastAPI HTTPS server.</p>
            <div class="sec-stack">
              <input id="gw-sms-url" type="url" value="${esc(cur.smsWebhookUrl || "")}" placeholder="SMS Webhook URL (https://your-sms-relay.workers.dev)">
              <input id="gw-api-base" type="url" value="${esc(cur.apiBase || "")}" placeholder="Optional FastAPI Server URL (https://api.yourdomain.com)">
            </div>
          </div>
        `}
        <p class="form-error" id="gw-err" role="alert" hidden></p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px">
          <button type="submit" class="btn btn-ink btn-sm">Save Gateway Settings</button>
          <button type="button" class="btn btn-ghost btn-sm" id="gw-reset">Clear Settings</button>
        </div>
      </form>`;

    $(".dialog-x", m.el).addEventListener("click", m.close);
    $$("[data-gw-tab]", m.el).forEach((b) => b.addEventListener("click", () => {
      if ($("#gw-apps-url", m.el)) cur.appsScriptUrl = $("#gw-apps-url", m.el).value.trim();
      if ($("#gw-apps-sms", m.el)) cur.appsScriptSmsEnabled = $("#gw-apps-sms", m.el).checked;
      if ($("#gw-ejs-svc", m.el)) cur.emailjsServiceId = $("#gw-ejs-svc", m.el).value.trim();
      if ($("#gw-ejs-tpl", m.el)) cur.emailjsTemplateId = $("#gw-ejs-tpl", m.el).value.trim();
      if ($("#gw-ejs-pub", m.el)) cur.emailjsPublicKey = $("#gw-ejs-pub", m.el).value.trim();
      if ($("#gw-sms-url", m.el)) cur.smsWebhookUrl = $("#gw-sms-url", m.el).value.trim();
      if ($("#gw-api-base", m.el)) cur.apiBase = $("#gw-api-base", m.el).value.trim();
      tab = b.dataset.gwTab;
      drawGw();
    }));

    const cpBtn = $("#gw-copy-gs", m.el);
    if (cpBtn) cpBtn.addEventListener("click", () => copyText(APPS_SCRIPT_SNIPPET));

    $("#gw-reset", m.el).addEventListener("click", () => {
      localStorage.removeItem("wc_gateway_config");
      toast("Gateway settings cleared.");
      m.close();
      if (onSaved) onSaved();
    });

    $("#gw-form", m.el).addEventListener("submit", (e) => {
      e.preventDefault();
      if ($("#gw-apps-url", m.el)) cur.appsScriptUrl = $("#gw-apps-url", m.el).value.trim();
      if ($("#gw-apps-sms", m.el)) cur.appsScriptSmsEnabled = $("#gw-apps-sms", m.el).checked;
      if ($("#gw-ejs-svc", m.el)) cur.emailjsServiceId = $("#gw-ejs-svc", m.el).value.trim();
      if ($("#gw-ejs-tpl", m.el)) cur.emailjsTemplateId = $("#gw-ejs-tpl", m.el).value.trim();
      if ($("#gw-ejs-pub", m.el)) cur.emailjsPublicKey = $("#gw-ejs-pub", m.el).value.trim();
      if ($("#gw-sms-url", m.el)) cur.smsWebhookUrl = $("#gw-sms-url", m.el).value.trim();
      if ($("#gw-api-base", m.el)) cur.apiBase = $("#gw-api-base", m.el).value.trim();

      const badUrl = [cur.appsScriptUrl, cur.smsWebhookUrl, cur.apiBase].some((u) => u && !u.startsWith("https://"));
      if (badUrl) {
        const err = $("#gw-err", m.el);
        err.textContent = "All gateway / webhook URLs must start with https://";
        err.hidden = false;
        return;
      }
      const badEjs = [cur.emailjsServiceId, cur.emailjsTemplateId, cur.emailjsPublicKey].some((x) => x && /\s|@/.test(x));
      if (badEjs) {
        const err = $("#gw-err", m.el);
        err.textContent = "EmailJS Service ID, Template ID, and Public Key cannot contain @ or spaces.";
        err.hidden = false;
        return;
      }
      cur.v = 2;
      localStorage.setItem("wc_gateway_config", JSON.stringify(cur));
      toast("Live Email / SMS OTP gateway saved cleanly!", "good");
      m.close();
      if (onSaved) onSaved();
    });
  };
  drawGw();
}

async function openSecurityModal(initialTab = "methods") {
  if (!S.user) return;
  const host = openModal(`<div class="sec-modal"><div class="skel-title"></div><div class="skel-block"></div></div>`, "Account Security & 2-Step Verification");
  let data;
  try {
    data = await api("/api/auth/security");
  } catch (err) {
    host.close();
    toast(err.message || "Could not load account security details.", "action");
    return;
  }

  let activeTab = initialTab;
  let emailChallenge = null;
  let fbEmailNotice = null;
  let phoneChallenge = null;
  let mfaSetupChallenge = null;
  let totpSetup = null;
  let freshBackupCodes = null;

  const draw = () => {
    const u = data.user || S.user;
    const pref = data.preferences || {};
    const prov = data.providers || {};
    const tabsHtml = `
      <div class="card-head" style="margin-bottom:12px;gap:12px;align-items:flex-start;padding-right:44px;">
        <div>
          <h2 style="margin-bottom:2px">Security &amp; 2-Step Verification</h2>
          <p class="sub">${esc(u.name)} &bull; ${esc(ROLE_NAMES[u.role] || u.role)}</p>
        </div>
        <span class="pill ${u.mfa_enabled ? "clear" : "due"} sm">
          ${ic(u.mfa_enabled ? "shield-check" : "shield-lock", 14, 2)}
          ${u.mfa_enabled ? `2FA On (${u.mfa_method.toUpperCase()})` : "2FA Off"}
        </span>
      </div>
      <div class="seg sec-tabs" role="tablist" id="sec-tabs">
        <button type="button" data-sec-tab="methods" class="${activeTab === "methods" ? "on" : ""}">Email &amp; Phone</button>
        <button type="button" data-sec-tab="mfa" class="${activeTab === "mfa" ? "on" : ""}">2-Step (2FA)</button>
        <button type="button" data-sec-tab="activity" class="${activeTab === "activity" ? "on" : ""}">Sessions</button>
        <button type="button" data-sec-tab="cloud" class="${activeTab === "cloud" ? "on" : ""}">Cloud &amp; DNS</button>
      </div>`;

    let bodyHtml = "";
    if (activeTab === "methods") {
      bodyHtml = `
        <div class="sec-grid">
          <div class="sec-box">
            <div class="sec-box-head">
              <b>${ic("mail", 16, 2)} Email Address</b>
              <span class="pill ${u.email_verified ? "clear" : "due"} sm">${u.email_verified ? "Verified" : "Unverified"}</span>
            </div>
            <div class="sec-inline-row">
              <input type="email" id="sec-email-inp" value="${esc(String(u.email || "").includes("@") ? u.email : "")}" placeholder="you@example.com" aria-label="Email address">
              <button type="button" class="btn btn-ink btn-sm" id="sec-send-email">${emailChallenge ? "Resend code" : (u.email_verified ? "Re-verify / Update" : "Send verification")}</button>
            </div>
            ${fbEmailNotice ? `<div class="otp-status-banner" role="status" style="margin-top:8px">
              <span class="round sm bg-green t-green">${ic("mail", 16, 2)}</span>
              <div>
                <b>Verification email sent via Firebase</b>
                <small>Sent to <b>${esc(fbEmailNotice)}</b>. Open your Gmail inbox (check Spam/Promotions too) and click the verification link.</small>
              </div>
            </div>` : ""}
            ${emailChallenge ? `<div class="sec-verify-area">
              ${otpStatusBanner(emailChallenge, "Email verification code sent")}
              <div class="sec-inline-row">
                <input type="text" id="sec-email-code" placeholder="Enter 6-digit code from email" maxlength="8" inputmode="numeric" aria-label="Email verification code">
                <button type="button" class="btn btn-ink btn-sm" id="sec-confirm-email">Verify Email</button>
              </div>
            </div>` : ""}
          </div>

          <div class="sec-box">
            <div class="sec-box-head">
              <b>${ic("phone", 16, 2)} Mobile Number (SMS OTP)</b>
              <span class="pill ${u.phone_verified ? "clear" : "none"} sm">${u.phone_verified ? "Verified" : (u.phone ? "Unverified" : "Not linked")}</span>
            </div>
            <div class="sec-inline-row">
              <input type="tel" id="sec-phone-inp" value="${esc(u.phone || "")}" placeholder="10-digit mobile (e.g. 9876543210)" maxlength="15" inputmode="tel" aria-label="Mobile number">
              <button type="button" class="btn btn-ink btn-sm" id="sec-send-phone">${phoneChallenge ? "Resend OTP" : "Send OTP"}</button>
            </div>
            ${phoneChallenge ? `<div class="sec-verify-area">
              ${otpStatusBanner(phoneChallenge, "SMS verification code sent")}
              <div class="sec-inline-row">
                <input type="text" id="sec-phone-code" placeholder="Enter 6-digit SMS OTP" maxlength="8" inputmode="numeric" aria-label="SMS verification code">
                <button type="button" class="btn btn-ink btn-sm" id="sec-confirm-phone">Verify Phone</button>
              </div>
            </div>` : ""}
          </div>

          <div class="sec-box">
            <div class="sec-box-head">
              <b>${ic("user-check", 16, 2)} Google Sign-In</b>
              <span class="pill ${u.google_linked ? "clear" : "none"} sm">${u.google_linked ? "Linked" : "Not linked"}</span>
            </div>
            <p class="sub" style="margin:6px 0 10px;">${u.google_linked ? "Your account can sign in seamlessly via Google." : "Link a Google Workspace or Gmail identity to enable 1-click Google sign-in."}</p>
            <button type="button" class="btn btn-ghost btn-sm" id="sec-link-google">
              ${u.google_linked ? `${ic("circle-check", 14, 2)} Re-link Google Account` : `${ic("link", 14, 2)} Link Google Account`}
            </button>
          </div>

          <div class="sec-box">
            <div class="sec-box-head"><b>${ic("lock", 16, 2)} Change Password</b></div>
            <form id="sec-pw-form" class="sec-stack" novalidate>
              <input type="password" id="sec-pw-cur" placeholder="Current password" required autocomplete="current-password">
              <input type="password" id="sec-pw-new" placeholder="New password (min 10 chars)" required minlength="10" autocomplete="new-password">
              <button type="submit" class="btn btn-ghost btn-sm">Update password &amp; sign out others</button>
            </form>
          </div>
        </div>`;
    } else if (activeTab === "mfa") {
      bodyHtml = `
        <div class="sec-grid">
          ${u.mfa_enabled ? `
            <div class="sec-box">
              <div class="sec-box-head">
                <b>${ic("shield-check", 16, 2)} 2-Step Verification is Active</b>
                <span class="pill clear sm">${esc(u.mfa_method.toUpperCase())}</span>
              </div>
              <p class="sub" style="margin:8px 0 10px;">Backup recovery codes remaining: <b>${data.backup_codes_remaining}</b>. Keep recovery codes stored safely offline.</p>
              <form id="sec-mfa-disable" class="sec-stack" novalidate>
                <label class="field" style="margin-bottom:0"><span>Confirm current password or 2FA code to disable</span>
                  <input type="password" id="sec-mfa-dis-secret" placeholder="Password or 6-digit / backup code" required>
                </label>
                <button type="submit" class="btn btn-ghost danger btn-sm">Disable 2-Step Verification</button>
              </form>
            </div>
          ` : `
            <div class="sec-box">
              <div class="sec-box-head"><b>${ic("qrcode", 16, 2)} Option 1: Authenticator App (Recommended)</b><span class="pill clear sm">Zero SMS Fees</span></div>
              <p class="sub" style="margin:6px 0 10px;">Works with Google Authenticator, Microsoft Authenticator, or Authy (RFC-6238 TOTP) — online and offline.</p>
              ${totpSetup ? `
                <div class="sec-totp-wrap">
                  <div class="sec-totp-qr" id="sec-totp-qr" aria-label="Authenticator setup QR code"></div>
                  <div style="flex:1;min-width:190px">
                    <small style="color:var(--ink-3);display:block;margin-bottom:4px">Manual Base32 Key:</small>
                    <code class="sec-secret">${esc(totpSetup.secret)}</code>
                    <div class="sec-inline-row" style="margin-top:10px">
                      <input type="text" id="sec-totp-code" placeholder="Enter 6-digit code" maxlength="6" inputmode="numeric" aria-label="Authenticator 6-digit code">
                      <button type="button" class="btn btn-ink btn-sm" id="sec-enable-totp">Verify &amp; Enable</button>
                    </div>
                  </div>
                </div>
              ` : `<button type="button" class="btn btn-ink btn-sm" id="sec-start-totp">${ic("qrcode", 15, 2)} Generate Authenticator QR</button>`}
            </div>

            <div class="sec-box">
              <div class="sec-box-head"><b>${ic("send", 16, 2)} Option 2: Email or SMS 2-Step OTP</b></div>
              <p class="sub" style="margin:6px 0 10px;">Receive a one-time 6-digit verification code on sign-in.</p>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
                <button type="button" class="btn btn-ghost btn-sm" id="sec-start-mfa-email">${ic("mail", 14, 2)} Use Email 2FA</button>
                <button type="button" class="btn btn-ghost btn-sm" id="sec-start-mfa-sms">${ic("phone", 14, 2)} Use SMS 2FA</button>
              </div>
              ${mfaSetupChallenge ? `<div class="sec-verify-area">
                ${otpStatusBanner(mfaSetupChallenge, "2FA setup code sent")}
                <div class="sec-inline-row">
                  <input type="text" id="sec-mfa-otp-code" placeholder="Enter 6-digit code" maxlength="8" inputmode="numeric" aria-label="2FA setup code">
                  <button type="button" class="btn btn-ink btn-sm" id="sec-enable-otp-mfa">Verify &amp; Enable 2FA</button>
                </div>
              </div>` : ""}
            </div>
          `}

          ${freshBackupCodes ? `<div class="sec-box sec-backup-box">
            <div class="sec-box-head"><b>${ic("key", 16, 2)} Save Your Single-Use Backup Recovery Codes</b><span class="pill action sm">Shown Once</span></div>
            <p class="sub" style="margin:6px 0 10px;">Store these 8 codes safely. Each works once if you lose your phone or Authenticator app.</p>
            <div class="sec-backup-grid">${freshBackupCodes.map((c) => `<code>${esc(c)}</code>`).join("")}</div>
            <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
              <button type="button" class="btn btn-ghost btn-sm" id="sec-copy-backups">${ic("copy", 14, 2)} Copy all codes</button>
            </div>
          </div>` : ""}
        </div>`;
    } else if (activeTab === "activity") {
      const events = data.events || [];
      bodyHtml = `
        <div class="sec-grid">
          <div class="sec-box">
            <div class="sec-box-head">
              <b>${ic("shield-check", 16, 2)} Active Sessions &amp; Access Audit</b>
              <span class="pill clear sm">${data.active_sessions || 1} active</span>
            </div>
            <p class="sub" style="margin:6px 0 10px;">Sign out every other browser or phone session using your account.</p>
            <button type="button" class="btn btn-ghost btn-sm" id="sec-revoke-others">${ic("logout", 14, 2)} Sign out other devices</button>
            <div class="sec-events">
              ${events.length ? events.map((ev) => `<div class="sec-event-row"><b>${esc(String(ev.action || "").replace(/_/g, " "))}</b><small>${esc((ev.at || "").replace("T", " ").slice(0, 19))} UTC</small></div>`).join("") : `<p class="sub">No recent security events logged.</p>`}
            </div>
          </div>

          <div class="sec-box">
            <div class="sec-box-head"><b>${ic("bell-ringing", 16, 2)} Alert &amp; Language Preferences</b></div>
            <form id="sec-pref-form" class="sec-stack" novalidate>
              <label class="field" style="margin:4px 0 0"><span>Preferred Language</span>
                <select id="sec-pref-lang">
                  <option value="en"${pref.lang === "en" ? " selected" : ""}>English</option>
                  <option value="gu"${pref.lang === "gu" ? " selected" : ""}>ગુજરાતી (Gujarati)</option>
                  <option value="hi"${pref.lang === "hi" ? " selected" : ""}>हिंदी (Hindi)</option>
                </select>
              </label>
              <label class="sec-check"><input type="checkbox" id="sec-pref-heat"${pref.alert_heat !== 0 && pref.alert_heat !== false ? " checked" : ""}><span>High WBGT Heat stress shift alerts</span></label>
              <label class="sec-check"><input type="checkbox" id="sec-pref-dust"${pref.alert_dust !== 0 && pref.alert_dust !== false ? " checked" : ""}><span>PM10 Dust suppression alerts</span></label>
              <label class="sec-check"><input type="checkbox" id="sec-pref-med"${pref.alert_medical !== 0 && pref.alert_medical !== false ? " checked" : ""}><span>Upcoming clinical exam reminders</span></label>
              <label class="field" style="margin:4px 0 0"><span>Emergency ICE / Family contact</span>
                <input type="text" id="sec-pref-ice" value="${esc(pref.emergency_contact || "")}" placeholder="Name &amp; phone for 108 referral">
              </label>
              <button type="submit" class="btn btn-ink btn-sm">Save preferences</button>
            </form>
          </div>
        </div>`;
    } else {
      bodyHtml = `
        <div class="sec-grid">
          <div class="sec-box">
            <div class="sec-box-head"><b>${ic("send", 16, 2)} Live Email &amp; SMS OTP Delivery</b>
              <span class="pill ${prov.email_live || prov.sms_live ? "clear" : "due"} sm">${prov.email_live ? "Email Live" : "Setup Required"}</span>
            </div>
            <p class="sub" style="margin:6px 0 10px;">
              Email OTP: <b>${prov.email_live ? "Connected (Live Inbox Delivery)" : "Not Connected"}</b> &bull;
              SMS OTP: <b>${prov.sms_live ? "Connected (Live SMS Webhook)" : "Not Connected"}</b>
            </p>
            <button type="button" class="btn btn-ink btn-sm" id="sec-open-gateway">${ic("settings", 14, 2)} Connect Email / SMS OTP Gateway</button>
          </div>

          <div class="sec-box">
            <div class="sec-box-head"><b>${ic("database", 16, 2)} Live Auth &amp; Firebase Spark Connection</b></div>
            <p class="sub" style="margin:6px 0 10px;">
              Google Sign-In Provider: <b>${prov.firebase_configured ? "Firebase Configured" : "Demo Sandbox Mode"}</b>
            </p>
            <p class="sub" style="margin:0 0 10px;">To connect real Gmail / Google Sign-In &amp; Email verification for free on Firebase Spark (or phone OTP via Blaze), save your Firebase Web App config below or set <code>WC_FIREBASE_*</code> / <code>WC_SMTP_*</code> on your FastAPI server:</p>
            <form id="sec-fb-form" class="sec-stack" novalidate>
              <input type="text" id="sec-fb-key" value="${esc((prov.firebase_config && prov.firebase_config.apiKey) || "")}" placeholder="Firebase Web apiKey (AIza...)" autocomplete="off">
              <input type="text" id="sec-fb-proj" value="${esc((prov.firebase_config && prov.firebase_config.projectId) || "")}" placeholder="Firebase projectId (e.g. workcheck-kachchh)">
              <input type="text" id="sec-fb-dom" value="${esc((prov.firebase_config && prov.firebase_config.authDomain) || "")}" placeholder="authDomain (e.g. workcheck-kachchh.firebaseapp.com)">
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="submit" class="btn btn-ink btn-sm">Save Client Firebase Config</button>
                <button type="button" class="btn btn-ghost btn-sm" id="sec-fb-clear">Reset to Sandbox</button>
              </div>
            </form>
          </div>

          <div class="sec-box">
            <div class="sec-box-head"><b>${ic("link", 16, 2)} Free Custom Domain &amp; Cloudflare DNS Setup</b></div>
            <p class="sub" style="margin:6px 0 8px;">Your GitHub Student Pack claims include <b>1-year free <code>.me</code></b> (Namecheap <code>nc.me</code>), <b>1-year free <code>.tech</code></b>, plus permanent free <b><code>is-a.dev</code></b> &amp; <b>Cloudflare Pages</b> (<code>.pages.dev</code>):</p>
            <ol style="margin:0 0 10px 18px;font-size:12.5px;color:var(--ink-2);line-height:1.55;">
              <li>Claim a free <code>.me</code> / <code>.tech</code> domain (note: Student Pack offers discounted <code>.com</code>; free tier covers <code>.me</code>, <code>.tech</code>, <code>.live</code>, <code>is-a.dev</code>).</li>
              <li>Point DNS <b>CNAME</b> record (<code>www</code> or subdomain) to <code>jaypatel29042008-glitch.github.io</code> (or Apex A records to GitHub Pages IPs).</li>
              <li>Proxy through <b>Cloudflare Free Plan</b> for Turnstile bot shield, DDoS protection, and HTTPS edge rules.</li>
            </ol>
            <button type="button" class="btn btn-ghost btn-sm" id="sec-copy-dns">${ic("copy", 14, 2)} Copy CNAME DNS Record</button>
          </div>
        </div>`;
    }

    host.el.innerHTML = `<button class="icon-btn dialog-x" type="button" aria-label="Close">${ic("x")}</button>${tabsHtml}<div id="sec-body">${bodyHtml}</div><p class="form-error" id="sec-err" role="alert" hidden></p>`;
    $(".dialog-x", host.el).addEventListener("click", host.close);

    // Tab switching
    $$("[data-sec-tab]", host.el).forEach((b) => b.addEventListener("click", () => {
      activeTab = b.dataset.secTab;
      draw();
    }));

    const showErr = (e) => {
      const box = $("#sec-err", host.el);
      if (box) {
        box.innerHTML = `${esc(e.message || String(e))}${(e && e.status === 503) ? ` <button type="button" class="link-inline" id="sec-err-gw">Connect Email / SMS OTP</button>` : ""}`;
        box.hidden = false;
        const gwLink = $("#sec-err-gw", box);
        if (gwLink) gwLink.addEventListener("click", () => { host.close(); openGatewayModal(() => openSecurityModal(activeTab)); });
      }
    };

    const gwBtn = $("#sec-open-gateway", host.el);
    if (gwBtn) gwBtn.addEventListener("click", () => { host.close(); openGatewayModal(() => openSecurityModal("cloud")); });
    $$("[data-open-gw]", host.el).forEach((b) => b.addEventListener("click", () => {
      host.close();
      openGatewayModal(() => openSecurityModal(activeTab));
    }));

    // Wire Email & Phone verification
    const sendEmailBtn = $("#sec-send-email", host.el);
    if (sendEmailBtn) {
      sendEmailBtn.addEventListener("click", async () => {
        try {
          const emailVal = $("#sec-email-inp", host.el).value.trim();
          const useFb = Boolean(
            window.WORKCHECK_STATIC_DATA &&
            window.WC_FIREBASE &&
            WC_FIREBASE.isConfigured() &&
            !WC_FIREBASE.hasLiveEmailOtpRelay(data.providers) &&
            !WC_FIREBASE.isPlaceholderEmail(emailVal)
          );
          if (useFb) {
            await WC_FIREBASE.sendSecurityVerificationEmail(emailVal);
            fbEmailNotice = emailVal;
            emailChallenge = null;
            draw();
            toast(`Real Firebase verification email sent to ${emailVal}!`, "good");
            return;
          }
          fbEmailNotice = null;
          emailChallenge = await api("/api/auth/email/send-verification", { method: "POST", body: { email: emailVal } });
          draw();
          pushSandboxOtpNotice(emailChallenge);
          toast("Verification code sent!");
        } catch (e) { showErr(e); }
      });
    }
    const confEmailBtn = $("#sec-confirm-email", host.el);
    if (confEmailBtn) {
      confEmailBtn.addEventListener("click", async () => {
        try {
          const r = await api("/api/auth/email/verify", { method: "POST", body: { challenge_id: emailChallenge.challenge_id, code: $("#sec-email-code", host.el).value.trim() } });
          S.user = r.user; data.user = r.user; emailChallenge = null;
          toast("Email verified!", "good");
          if ($(".side")) renderShell();
          draw();
        } catch (e) { showErr(e); }
      });
    }

    const sendPhoneBtn = $("#sec-send-phone", host.el);
    if (sendPhoneBtn) {
      sendPhoneBtn.addEventListener("click", async () => {
        try {
          phoneChallenge = await api("/api/auth/phone/send-otp", { method: "POST", body: { phone: $("#sec-phone-inp", host.el).value.trim() } });
          draw();
          pushSandboxOtpNotice(phoneChallenge);
          toast("SMS OTP sent!");
        } catch (e) { showErr(e); }
      });
    }
    const confPhoneBtn = $("#sec-confirm-phone", host.el);
    if (confPhoneBtn) {
      confPhoneBtn.addEventListener("click", async () => {
        try {
          const r = await api("/api/auth/phone/verify", { method: "POST", body: { challenge_id: phoneChallenge.challenge_id, code: $("#sec-phone-code", host.el).value.trim() } });
          S.user = r.user; data.user = r.user; phoneChallenge = null;
          toast("Mobile number verified & linked!", "good");
          if ($(".side")) renderShell();
          draw();
        } catch (e) { showErr(e); }
      });
    }

    const linkGoogleBtn = $("#sec-link-google", host.el);
    if (linkGoogleBtn) {
      linkGoogleBtn.addEventListener("click", async () => {
        try {
          let body = { demo_email: u.email };
          if (window.WC_FIREBASE && WC_FIREBASE.isConfigured()) {
            const fbRes = await WC_FIREBASE.signInWithGoogle();
            if (fbRes && fbRes.redirected) return;
            if (fbRes && fbRes.idToken) body = { firebase_id_token: fbRes.idToken };
          }
          const r = await api("/api/auth/google/link", { method: "POST", body });
          S.user = r.user; data.user = r.user;
          toast("Google account linked cleanly!", "good");
          draw();
        } catch (e) { showErr(e); }
      });
    }

    const pwForm = $("#sec-pw-form", host.el);
    if (pwForm) {
      pwForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          const r = await api("/api/auth/password", { method: "POST", body: { current: $("#sec-pw-cur", host.el).value, new: $("#sec-pw-new", host.el).value } });
          toast(r.message || "Password updated.", "good");
          $("#sec-pw-cur", host.el).value = ""; $("#sec-pw-new", host.el).value = "";
        } catch (err) { showErr(err); }
      });
    }

    // Wire 2FA setup & disable
    const startTotp = $("#sec-start-totp", host.el);
    if (startTotp) {
      startTotp.addEventListener("click", async () => {
        try {
          totpSetup = await api("/api/auth/mfa/setup/totp", { method: "POST" });
          draw();
        } catch (e) { showErr(e); }
      });
    }
    if (totpSetup && $("#sec-totp-qr", host.el) && window.qrcode) {
      const qr = qrcode(0, "M");
      qr.addData(totpSetup.otpauth_uri);
      qr.make();
      $("#sec-totp-qr", host.el).innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    }
    const enableTotp = $("#sec-enable-totp", host.el);
    if (enableTotp) {
      enableTotp.addEventListener("click", async () => {
        try {
          const r = await api("/api/auth/mfa/enable", { method: "POST", body: { method: "totp", code: $("#sec-totp-code", host.el).value.trim() } });
          S.user = r.user; data.user = r.user; data.backup_codes_remaining = (r.backup_codes || []).length;
          freshBackupCodes = r.backup_codes || null; totpSetup = null;
          toast("2-Step Verification (Authenticator) enabled!", "good");
          if ($(".side")) renderShell();
          draw();
        } catch (e) { showErr(e); }
      });
    }

    const startMfaOtp = async (method) => {
      try {
        mfaSetupChallenge = await api(`/api/auth/mfa/setup/send-code?method=${method}`, { method: "POST" });
        mfaSetupChallenge._method = method;
        draw();
        pushSandboxOtpNotice(mfaSetupChallenge);
      } catch (e) { showErr(e); }
    };
    const mfaEmailBtn = $("#sec-start-mfa-email", host.el);
    const mfaSmsBtn = $("#sec-start-mfa-sms", host.el);
    if (mfaEmailBtn) mfaEmailBtn.addEventListener("click", () => startMfaOtp("email"));
    if (mfaSmsBtn) mfaSmsBtn.addEventListener("click", () => startMfaOtp("sms"));
    const enableOtpMfa = $("#sec-enable-otp-mfa", host.el);
    if (enableOtpMfa) {
      enableOtpMfa.addEventListener("click", async () => {
        try {
          const r = await api("/api/auth/mfa/enable", {
            method: "POST",
            body: { method: mfaSetupChallenge._method, challenge_id: mfaSetupChallenge.challenge_id, code: $("#sec-mfa-otp-code", host.el).value.trim() },
          });
          S.user = r.user; data.user = r.user; data.backup_codes_remaining = (r.backup_codes || []).length;
          freshBackupCodes = r.backup_codes || null; mfaSetupChallenge = null;
          toast("2-Step Verification enabled!", "good");
          if ($(".side")) renderShell();
          draw();
        } catch (e) { showErr(e); }
      });
    }

    const copyBackups = $("#sec-copy-backups", host.el);
    if (copyBackups && freshBackupCodes) {
      copyBackups.addEventListener("click", () => copyText(`WorkCheck Kachchh 2FA Recovery Codes (${u.email}):\n${freshBackupCodes.join("\n")}`));
    }

    const disForm = $("#sec-mfa-disable", host.el);
    if (disForm) {
      disForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const val = $("#sec-mfa-dis-secret", host.el).value.trim();
        try {
          const r = await api("/api/auth/mfa/disable", { method: "POST", body: { password: val, code: val } });
          S.user = r.user; data.user = r.user; freshBackupCodes = null;
          toast("2-Step Verification turned off.", "good");
          if ($(".side")) renderShell();
          draw();
        } catch (err) { showErr(err); }
      });
    }

    // Wire Sessions, Preferences, and Cloud/Domain tabs
    const revBtn = $("#sec-revoke-others", host.el);
    if (revBtn) {
      revBtn.addEventListener("click", async () => {
        try {
          const r = await api("/api/auth/sessions/revoke-others", { method: "POST" });
          toast(`Signed out ${r.removed} other session(s).`, "good");
        } catch (e) { showErr(e); }
      });
    }

    const prefForm = $("#sec-pref-form", host.el);
    if (prefForm) {
      prefForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          const lang = $("#sec-pref-lang", host.el).value;
          const payload = {
            lang,
            alert_heat: $("#sec-pref-heat", host.el).checked,
            alert_dust: $("#sec-pref-dust", host.el).checked,
            alert_medical: $("#sec-pref-med", host.el).checked,
            emergency_contact: $("#sec-pref-ice", host.el).value.trim(),
          };
          await api("/api/auth/preferences", { method: "POST", body: payload });
          data.preferences = payload;
          try { localStorage.setItem("wc-lang", lang); } catch { /* ignore */ }
          document.documentElement.lang = lang;
          toast("Preferences saved!", "good");
          if (S.user && S.user.role === "worker" && typeof renderMe === "function") renderMe();
        } catch (err) { showErr(err); }
      });
    }

    const fbForm = $("#sec-fb-form", host.el);
    if (fbForm) {
      fbForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const cfg = {
          apiKey: $("#sec-fb-key", host.el).value.trim(),
          projectId: $("#sec-fb-proj", host.el).value.trim(),
          authDomain: $("#sec-fb-dom", host.el).value.trim(),
        };
        if (!cfg.apiKey || !cfg.projectId) return showErr(new Error("Enter both Firebase apiKey and projectId."));
        localStorage.setItem("wc_firebase_config", JSON.stringify(cfg));
        toast("Client Firebase config saved cleanly.", "good");
        openSecurityModal("cloud");
      });
      $("#sec-fb-clear", host.el).addEventListener("click", () => {
        localStorage.removeItem("wc_firebase_config");
        toast("Reverted to local Sandbox mode.");
        openSecurityModal("cloud");
      });
    }

    const copyDns = $("#sec-copy-dns", host.el);
    if (copyDns) {
      copyDns.addEventListener("click", () => copyText("Type: CNAME\nHost: @ (or www)\nTarget: jaypatel29042008-glitch.github.io\nTTL: Auto (Cloudflare Proxied)"));
    }
  };

  draw();
}
