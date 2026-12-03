/**
 * WorkCheck Kachchh — Free Serverless Gmail & SMS OTP Backend (Google Apps Script)
 * Deploy once at https://script.google.com/ -> New Project -> Paste this file ->
 * Deploy -> New deployment -> Web App -> Execute as: Me -> Who has access: Anyone.
 *
 * Security notes:
 * - OTPs are generated and stored on Google's servers (PropertiesService), NEVER in client JS.
 * - Maximum 5 verification attempts per challenge; 10-minute expiration; 30s resend cooldown.
 * - Optional SMS forwarding: set Script Property SMS_WEBHOOK_URL (e.g. Fast2SMS / MSG91 / Twilio relay)
 *   inside Project Settings -> Script Properties so SMS secrets stay private on Google's servers.
 */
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
        const smsWebhook = props.getProperty("SMS_WEBHOOK_URL");
        const smsToken = props.getProperty("SMS_WEBHOOK_TOKEN") || "";
        if (!smsWebhook) {
          props.deleteProperty(recKey);
          return _json({
            ok: false,
            status: 503,
            error: "SMS_WEBHOOK_URL Script Property is not configured on your Google Apps Script yet.",
          });
        }
        const headers = { "Content-Type": "application/json" };
        if (smsToken) headers["Authorization"] = "Bearer " + smsToken;
        const resp = UrlFetchApp.fetch(smsWebhook, {
          method: "post",
          contentType: "application/json",
          headers: headers,
          payload: JSON.stringify({
            to: "+91" + target,
            phone: target,
            code: code,
            message: "WorkCheck Kachchh OTP: " + code + " (valid 10 min). Never share this code.",
          }),
          muteHttpExceptions: true,
        });
        if (resp.getResponseCode() < 200 || resp.getResponseCode() >= 300) {
          props.deleteProperty(recKey);
          return _json({ ok: false, status: 502, error: "SMS gateway returned HTTP " + resp.getResponseCode() });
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
