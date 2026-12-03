/**
 * WorkCheck Kachchh — Free Serverless Gmail & SMS OTP Backend (Google Apps Script)
 * Deploy once at https://script.google.com/ -> New Project -> Paste this file ->
 * Deploy -> New deployment -> Web App -> Execute as: Me -> Who has access: Anyone.
 *
 * Security notes:
 * - OTPs are generated and stored on Google's servers (PropertiesService), NEVER in client JS.
 * - Maximum 5 verification attempts per challenge; 10-minute expiration; 30s resend cooldown.
 * - Android SIM SMS Gateway (Free ₹0, keeps all keys private inside Google's servers):
 *   Option A (Textbee.dev): set Script Properties `TEXTBEE_API_KEY` and `TEXTBEE_DEVICE_ID`
 *   Option B (httpSMS.com): set Script Properties `HTTPSMS_API_KEY` and `HTTPSMS_FROM` (+91...)
 *   Option C (Custom Relay): set Script Property `SMS_WEBHOOK_URL` (+ optional `SMS_WEBHOOK_TOKEN`)
 *   Set inside Project Settings -> Script Properties so SMS secrets never enter browser JS.
 */
function _sendSmsViaAndroidOrWebhook(props, targetTenDigit, code) {
  const toE164 = "+91" + targetTenDigit;
  const msg = "WorkCheck Kachchh OTP: " + code + " (valid 10 min). Never share this code.";
  const attempts = [];

  const tbKey = String(props.getProperty("TEXTBEE_API_KEY") || "").trim();
  const tbDev = String(props.getProperty("TEXTBEE_DEVICE_ID") || "").trim();
  if (tbKey && tbDev) {
    attempts.push({
      url: "https://api.textbee.dev/api/v1/gateway/send-sms",
      headers: { "x-api-key": tbKey, "Content-Type": "application/json" },
      payload: { deviceId: tbDev, recipients: [toE164], message: msg },
    });
  }

  const hsKey = String(props.getProperty("HTTPSMS_API_KEY") || "").trim();
  const rawHsFrom = String(props.getProperty("HTTPSMS_FROM") || "").trim();
  if (hsKey && rawHsFrom) {
    const hsDigits = rawHsFrom.replace(/\D/g, "");
    const hsFrom = rawHsFrom.startsWith("+") ? rawHsFrom : (hsDigits.length === 12 && hsDigits.startsWith("91") ? "+" + hsDigits : "+91" + hsDigits.slice(-10));
    attempts.push({
      url: "https://api.httpsms.com/v1/messages/send",
      headers: { "x-api-key": hsKey, "Content-Type": "application/json", Accept: "application/json" },
      payload: { from: hsFrom, to: toE164, content: msg },
    });
  }

  const smsWebhook = String(props.getProperty("SMS_WEBHOOK_URL") || "").trim();
  if (smsWebhook) {
    const headers = { "Content-Type": "application/json" };
    const smsToken = String(props.getProperty("SMS_WEBHOOK_TOKEN") || "").trim();
    if (smsToken) headers["Authorization"] = "Bearer " + smsToken;
    attempts.push({
      url: smsWebhook,
      headers: headers,
      payload: { to: toE164, phone: targetTenDigit, code: code, message: msg },
    });
  }

  if (!attempts.length) {
    return {
      ok: false,
      status: 503,
      error: "Add TEXTBEE_API_KEY + TEXTBEE_DEVICE_ID (or HTTPSMS_API_KEY + HTTPSMS_FROM) in Apps Script Script Properties.",
    };
  }

  let lastStatus = 502;
  for (let i = 0; i < attempts.length; i += 1) {
    const item = attempts[i];
    const resp = UrlFetchApp.fetch(item.url, {
      method: "post",
      contentType: "application/json",
      headers: item.headers,
      payload: JSON.stringify(item.payload),
      muteHttpExceptions: true,
    });
    const codeHttp = resp.getResponseCode();
    if (codeHttp >= 200 && codeHttp < 300) {
      return { ok: true };
    }
    lastStatus = codeHttp;
  }
  return { ok: false, status: 502, error: "SMS gateway returned HTTP " + lastStatus };
}
function _json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function _sha256Hex(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map((b) => ((b + 256) % 256).toString(16).padStart(2, "0")).join("");
}

function _maskTarget(t) {
  const s = String(t || "");
  if (s.includes("@")) {
    const parts = s.split("@");
    const loc = parts[0];
    return loc.slice(0, Math.min(2, loc.length)) + "***@" + parts[1];
  }
  const d = s.replace(/\D/g, "");
  return d.length >= 4 ? "+91 ••••••" + d.slice(-4) : "***";
}

function doPost(e) {
  const props = PropertiesService.getScriptProperties();
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const action = String(body.action || "");
    const nowMs = Date.now();

    if (action === "send_otp") {
      const channel = body.channel === "sms" ? "sms" : "email";
      const rawTarget = String(body.target || body.email || body.phone || "").trim();
      const target = channel === "email" ? rawTarget.toLowerCase() : rawTarget.replace(/\D/g, "").slice(-10);

      if (channel === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(target)) {
        return _json({ ok: false, error: "Enter a valid email address." });
      }
      if (channel === "sms" && target.length !== 10) {
        return _json({ ok: false, error: "Enter a valid 10-digit Indian mobile number." });
      }

      const cooldownKey = "cd_" + _sha256Hex(channel + ":" + target);
      const lastSent = Number(props.getProperty(cooldownKey) || "0");
      if (nowMs - lastSent < 30000) {
        const waitSec = Math.ceil((30000 - (nowMs - lastSent)) / 1000);
        return _json({ ok: false, status: 429, error: "Please wait " + waitSec + "s before requesting another OTP." });
      }

      const code = String(Math.floor(100000 + Math.random() * 900000));
      const challengeId = Utilities.getUuid();
      const recKey = "otp_" + challengeId;
      props.setProperty(
        recKey,
        JSON.stringify({
          target: target,
          channel: channel,
          code_hash: _sha256Hex(challengeId + ":" + code),
          attempts: 0,
          max_attempts: 5,
          expires_at: nowMs + 10 * 60 * 1000,
          used: false,
        })
      );
      props.setProperty(cooldownKey, String(nowMs));

      const purposeLabel = String(body.purpose || "Verification").replace(/_/g, " ");
      if (channel === "email") {
        const subject = "WorkCheck Kachchh — Your 6-digit verification code (" + purposeLabel + ")";
        const textBody =
          "Your WorkCheck Kachchh verification code is: " +
          code +
          "\n\nThis code is valid for 10 minutes. Never share this code with anyone.\nIf you did not request this code, you can ignore this email.";
        GmailApp.sendEmail(target, subject, textBody);
      } else {
        const smsRes = _sendSmsViaAndroidOrWebhook(props, target, code);
        if (!smsRes.ok) {
          props.deleteProperty(recKey);
          return _json(smsRes);
        }
      }

      return _json({
        ok: true,
        challenge_id: challengeId,
        channel: channel,
        delivery_channel: channel,
        masked_target: _maskTarget(target),
        expires_in_seconds: 600,
        resend_after_seconds: 30,
      });
    }

    if (action === "verify_otp") {
      const challengeId = String(body.challenge_id || "").trim();
      const rawCode = String(body.code || "").trim().replace(/[-\s]/g, "");
      const recKey = "otp_" + challengeId;
      const raw = props.getProperty(recKey);
      if (!raw) return _json({ ok: false, status: 400, error: "Verification code expired or invalid. Request a fresh OTP." });

      const rec = JSON.parse(raw);
      if (rec.used || nowMs > rec.expires_at) {
        props.deleteProperty(recKey);
        return _json({ ok: false, status: 400, error: "This OTP has expired. Request a new one." });
      }
      if (rec.attempts >= rec.max_attempts) {
        props.deleteProperty(recKey);
        return _json({ ok: false, status: 429, error: "Too many wrong OTP attempts. Request a new code." });
      }
      if (_sha256Hex(challengeId + ":" + rawCode) !== rec.code_hash) {
        rec.attempts += 1;
        props.setProperty(recKey, JSON.stringify(rec));
        return _json({ ok: false, status: 401, error: "That OTP code does not match. Check your " + rec.channel + " and try again." });
      }

      props.deleteProperty(recKey);
      return _json({ ok: true, target: rec.target, channel: rec.channel });
    }

    return _json({ ok: false, status: 400, error: "Unsupported action." });
  } catch (err) {
    return _json({ ok: false, status: 500, error: String(err && err.message ? err.message : err) });
  }
}
