"use strict";
const turbine = (x, y, h, delay) => `<g opacity=".85"><line x1="${x}" y1="${y}" x2="${x}" y2="${y - h}" stroke="#fff" stroke-width="3" stroke-linecap="round"/><g class="blades" style="transform-origin:${x}px ${y - h}px;animation-delay:${delay}s">${[0, 120, 240].map((a) => `<line x1="${x}" y1="${y - h}" x2="${x}" y2="${y - h - h * 0.55}" stroke="#fff" stroke-width="2.6" stroke-linecap="round" transform="rotate(${a} ${x} ${y - h})"/>`).join("")}</g><circle cx="${x}" cy="${y - h}" r="3.4" fill="#fff"/></g>`;
const SCENE = `<svg class="scene" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4553E2"/><stop offset=".42" stop-color="#7A87F6"/><stop offset=".62" stop-color="#BDB4F3"/><stop offset=".74" stop-color="#F3C8CF"/><stop offset=".8" stop-color="#FDE3CC"/></linearGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#FFF3DD" stop-opacity=".95"/><stop offset=".35" stop-color="#FFE4C6" stop-opacity=".5"/><stop offset="1" stop-color="#FFE4C6" stop-opacity="0"/></radialGradient>
    <linearGradient id="pan" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBE6DE"/><stop offset=".5" stop-color="#E9E9FC"/><stop offset="1" stop-color="#CBD0FA"/></linearGradient>
  </defs>
  <rect width="800" height="1000" fill="url(#sky)"/>
  <circle cx="560" cy="700" r="270" fill="url(#glow)"/><circle cx="560" cy="700" r="66" fill="#FFF6E6"/>
  <g fill="#fff" opacity=".2"><rect x="70" y="470" width="240" height="16" rx="8"/><rect x="130" y="496" width="150" height="12" rx="6"/><rect x="520" y="400" width="210" height="14" rx="7"/><rect x="480" y="424" width="130" height="10" rx="5"/></g>
  ${turbine(90, 772, 118, 0)}${turbine(190, 776, 96, -1.3)}${turbine(280, 778, 78, -2.4)}
  <g stroke="#6770D8" stroke-linecap="round" fill="none" opacity=".75">
    <path stroke-width="5" d="M640 778V664M690 778V664M628 664H770M650 664V632M650 632L770 664M650 632L628 664" />
    <path stroke-width="3" d="M640 720H690M640 720L690 760M690 720L640 760M738 664V700"/>
    <path stroke-width="4" d="M742 778V716M776 778V716M730 716H800"/>
  </g>
  <rect x="726" y="700" width="24" height="12" rx="2" fill="#6770D8" opacity=".75"/>
  <path d="M0 782C120 762 260 772 400 778S680 770 800 762V830H0Z" fill="#B7B0EC"/>
  <rect y="790" width="800" height="210" fill="url(#pan)"/>
  <ellipse cx="560" cy="838" rx="110" ry="16" fill="#FFF3DF" opacity=".85"/>
  <g stroke="#fff" stroke-width="2" opacity=".6" fill="none"><path d="M0 812H800M0 850H800M0 910H800"/><path d="M400 790L60 1000M400 790L280 1000M400 790L520 1000M400 790L740 1000M400 790L-160 1000M400 790L960 1000"/></g>
  <path d="M30 845C70 780 110 744 142 740C176 744 222 786 262 845Z" fill="#fff"/><path d="M142 740C176 744 222 786 262 845H160C164 804 156 768 142 740Z" fill="#CDD2FA"/>
  <path d="M190 846C214 808 240 790 258 788C278 790 306 812 332 846Z" fill="#F7F7FF"/><path d="M258 788C278 790 306 812 332 846H270C274 824 268 802 258 788Z" fill="#D8DCFB"/>
  <g transform="translate(486 842)" fill="#232A58"><path d="M6 8a12 12 0 0 1 24 0Z" fill="#F5A524"/><rect x="2" y="7" width="32" height="3.4" rx="1.7" fill="#F5A524"/><circle cx="18" cy="16" r="8.5"/><path d="M6 28q12-6 24 0l3 34H3Z"/><rect x="6" y="60" width="10" height="36" rx="5"/><rect x="20" y="60" width="10" height="36" rx="5"/><path d="M30 32l26 16" stroke="#232A58" stroke-width="7" stroke-linecap="round"/><path d="M78 2L48 98" stroke="#232A58" stroke-width="4" stroke-linecap="round"/><path d="M34 96h28" stroke="#232A58" stroke-width="5" stroke-linecap="round"/></g>
</svg>`;

const TEST_ACCOUNTS = [
  ["clinic@workcheck.demo", "Demo-Clinic-2026", "Clinic team", "Sees each worker", "stethoscope"],
  ["ddo@workcheck.demo", "Demo-DDO-2026", "District office", "Totals only", "building-factory-2"],
  ["site@workcheck.demo", "Demo-Site-2026", "Site supervisor", "Heat at the site", "helmet"],
  ["worker@workcheck.demo", "Demo-Worker-2026", "Worker", "Own record only", "heartbeat"],
];

const GOOGLE_G_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.6 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12Z"/><path fill="#4285F4" d="M12 21.5c2.6 0 4.8-.9 6.4-2.4l-3.1-2.5c-.8.6-1.9 1-3.3 1-2.5 0-4.7-1.7-5.5-4.1l-3.2 2.5c1.5 3.2 4.8 5.5 8.7 5.5Z"/><path fill="#FBBC05" d="M6.5 13.5c-.2-.6-.3-1.2-.3-1.8s.1-1.2.3-1.8L3.3 7.4C2.8 8.7 2.5 10.1 2.5 11.7s.3 3 .8 4.3l3.2-2.5Z"/><path fill="#34A853" d="M12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5c-3.9 0-7.2 2.3-8.7 5.5l3.2 2.5C7.3 7.7 9.5 6 12 6Z"/></svg>`;

function renderLogin() {
  runCleanup();
  S.page = null;
  let authOpts = { demo: true, providers: {} };
  let mode = "password"; // "password" | "otp" | "forgot"
  let otpChannel = "email"; // "email" | "sms"
  let forgotChannel = "email"; // "email" | "sms"
  let otpChallenge = null;
  let forgotChallenge = null;
  let mfaChallenge = null;
  let countdownHandle = null;

  const stopTimer = () => {
    if (countdownHandle) { clearInterval(countdownHandle); countdownHandle = null; }
  };
  onCleanup(stopTimer);

  const finishSignIn = (user) => {
    stopTimer();
    if (typeof clearSandboxInbox === "function") clearSandboxInbox();
    S.user = user;
    $("#app").innerHTML = "";
    if (location.hash.length > 2 && !location.hash.startsWith("#/login")) route();
    else location.hash = `#/${NAV[S.user.role][0][0]}`;
  };

  const openGoogleChooser = () => {
    const prov = authOpts.providers || {};
    const fbCfg = prov.firebase_config || (window.WC_FIREBASE ? WC_FIREBASE.getConfig() : null);
    const fbReady = Boolean((window.WC_FIREBASE && WC_FIREBASE.isConfigured()) || prov.firebase_configured);
    const showDemo = authOpts.demo !== false;
    const modal = openModal(`
      <h2 style="display:flex;align-items:center;gap:9px;">${GOOGLE_G_SVG} Continue with Google</h2>
      <p class="sub">${fbReady ? "Sign in directly with your real Google Account via Firebase Authentication." : "Choose your WorkCheck Google-linked account (demo sandbox) or enter a linked workspace Google email."}</p>
      ${fbReady ? `<button type="button" class="btn btn-google btn-full" id="g-real-popup" style="margin:6px 0 12px;">${GOOGLE_G_SVG} Sign in with your Google Account</button>` : ""}
      ${showDemo ? `
        ${fbReady ? `<div class="divider"><span>Or test with a demo role</span></div>` : ""}
        <div class="google-acc-list">
          ${TEST_ACCOUNTS.map(([em, , n, d, icn]) => `
            <button type="button" class="test-acc google-pick" data-g-email="${esc(em)}">
              <span class="round sm bg-indigo">${ic(icn, 16, 2)}</span>
              <span><b>${esc(n)} · ${esc(em)}</b><small>${esc(d)}</small></span>
            </button>`).join("")}
        </div>` : ""}
      <form id="g-custom-form" class="sec-stack" style="margin-top:12px" novalidate>
        <div class="divider"><span>Or enter linked Google email${fbReady || prov.google_client_id ? " / ID token" : ""}</span></div>
        <div class="sec-inline-row">
          <input id="g-custom-email" type="text" placeholder="${fbCfg ? "Firebase ID token or linked email" : "Linked workspace Google email"}">
          <button type="submit" class="btn btn-ink btn-sm">Continue</button>
        </div>
        <p class="form-error" id="g-err" role="alert" hidden></p>
      </form>
    `, "Continue with Google");

    const runGoogle = async (payload) => {
      const err = $("#g-err", modal.el);
      if (err) err.hidden = true;
      try {
        const res = await api("/api/auth/google", { method: "POST", body: payload });
        modal.close();
        if (res && res.mfa_required) {
          mfaChallenge = { ...res, _issuedAt: Date.now() };
          drawCard();
          if (typeof pushSandboxOtpNotice === "function") pushSandboxOtpNotice(mfaChallenge);
        } else {
          finishSignIn(res);
        }
      } catch (e) {
        if (err) { err.textContent = e.message; err.hidden = false; }
      }
    };

    const realBtn = $("#g-real-popup", modal.el);
    if (realBtn && window.WC_FIREBASE) {
      realBtn.addEventListener("click", async () => {
        const err = $("#g-err", modal.el);
        if (err) err.hidden = true;
        realBtn.disabled = true;
        try {
          const fbRes = await WC_FIREBASE.signInWithGoogle();
          if (fbRes && fbRes.redirected) return;
          if (!fbRes || !fbRes.idToken) throw new Error("Google sign-in did not return an ID token.");
          await runGoogle({ firebase_id_token: fbRes.idToken });
        } catch (ex) {
          if (err) { err.textContent = ex.message || "Google sign-in failed."; err.hidden = false; }
        } finally {
          realBtn.disabled = false;
        }
      });
    }

    $$(".google-pick", modal.el).forEach((b) => b.addEventListener("click", () => runGoogle({ demo_email: b.dataset.gEmail })));
    $("#g-custom-form", modal.el).addEventListener("submit", (e) => {
      e.preventDefault();
      const val = $("#g-custom-email", modal.el).value.trim();
      if (!val) return;
      if (val.split(".").length === 3 && val.length > 60) {
        runGoogle(fbCfg ? { firebase_id_token: val } : { id_token: val });
      } else {
        runGoogle({ demo_email: val });
      }
    });
  };

  $("#app").innerHTML = `<div class="login">
    <section class="login-art">
      ${SCENE}
      <div class="login-copy">
        <div class="logo on-dark">${logoMark()}<div><b>WorkCheck</b><span>Kachchh</span></div></div>
        <h1>Every worker followed, from first alert to last check.</h1>
        <p>Clear risk. Clear next step. Built for the salt pans, ports and plants of Kachchh.</p>
      </div>
      <div class="float-card fc1"><span class="av av1" aria-hidden="true">KP<i>${ic("pick", 12, 2)}</i></span><div><b>Kishan P.</b><span>Stone crusher operator</span></div>${pill("due", "Hearing test due", true)}</div>
      <div class="float-card fc2"><span class="round sm bg-action t-action">${ic("temperature-sun", 16, 2)}</span><div><b>2.3 safe hours</b><span>Per shift, April to October</span></div></div>
    </section>
    <main class="login-form" id="main" tabindex="-1">
      <div class="login-panel" id="login-card-inner"></div>
    </main>
  </div>`;

  const card = $("#login-card-inner");

  const showLoginErr = (ex, typedIdent = "") => {
    const err = $("#login-error", card);
    if (!err) return;
    const msg = ex && ex.message ? ex.message : String(ex);
    const offerOtpSwitch = mode === "forgot" && ex && ex.status === 404;
    err.innerHTML = `${esc(msg)}${offerOtpSwitch ? ` <div style="margin-top:8px"><button type="button" class="btn btn-ghost btn-sm" id="fp-switch-otp">${ic("send", 14, 2)} Sign in immediately with ${forgotChannel === "sms" ? "Phone" : "Email"} OTP instead</button></div>` : ""}`;
    err.hidden = false;
    const swBtn = $("#fp-switch-otp", err);
    if (swBtn) {
      swBtn.addEventListener("click", () => {
        otpChannel = forgotChannel;
        otpChallenge = null;
        mode = "otp";
        drawCard();
        const inp = $("#otp-identity", card);
        if (inp && typedIdent) { inp.value = typedIdent; inp.focus(); }
      });
    }
  };

  const fmtMMSS = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  const bindOtpCountdown = (challenge, expirySel, resendSel) => {
    stopTimer();
    if (!challenge) return;
    const issued = challenge._issuedAt || Date.now();
    const ttlMs = (challenge.expires_in_seconds || 600) * 1000;
    const cdMs = (challenge.resend_after_seconds || 30) * 1000;
    const tick = () => {
      const elapsed = Date.now() - issued;
      const expLeft = Math.max(0, Math.ceil((ttlMs - elapsed) / 1000));
      const cdLeft = Math.max(0, Math.ceil((cdMs - elapsed) / 1000));
      const expEl = $(expirySel, card);
      if (expEl) expEl.textContent = expLeft > 0 ? `Expires in ${fmtMMSS(expLeft)}` : "OTP expired — request a new one";
      const rsEl = $(resendSel, card);
      if (rsEl) {
        if (cdLeft > 0) {
          rsEl.disabled = true;
          rsEl.textContent = `Resend OTP (${cdLeft}s)`;
        } else {
          rsEl.disabled = false;
          rsEl.textContent = "Resend fresh OTP";
        }
      }
      if (expLeft <= 0 && cdLeft <= 0) stopTimer();
    };
    tick();
    countdownHandle = setInterval(tick, 1000);
  };

  const shouldUseFirebaseEmail = (ch, ident) => Boolean(
    ch === "email" &&
    window.WORKCHECK_STATIC_DATA &&
    window.WC_FIREBASE &&
    WC_FIREBASE.isConfigured() &&
    !WC_FIREBASE.hasLiveEmailOtpRelay(authOpts.providers) &&
    !WC_FIREBASE.isPlaceholderEmail(ident)
  );

  const showFbStatusBanner = (title, email) => {
    const box = $("#fb-email-status", card);
    if (!box) return;
    box.innerHTML = `<span class="round sm bg-green t-green">${ic("mail", 16, 2)}</span><div><b>${esc(title)}</b><small>Sent to <b>${esc(email)}</b> via Firebase Auth. Open your Gmail inbox (and check Spam/Promotions if not immediately visible).</small></div>`;
    box.hidden = false;
  };

  const channelToggleHtml = (selected) => `
    <div class="ch-toggle seg" role="group" aria-label="Choose OTP delivery method">
      <button type="button" data-otp-ch="email" class="${selected === "email" ? "on" : ""}">${ic("mail", 14, 2)} Email</button>
      <button type="button" data-otp-ch="sms" class="${selected === "sms" ? "on" : ""}">${ic("phone", 14, 2)} Phone Number (+91)</button>
    </div>`;

  const drawCard = () => {
    stopTimer();
    if (mfaChallenge) {
      const mLabel = mfaChallenge.method === "totp"
        ? "Authenticator App (6-digit TOTP)"
        : (mfaChallenge.method === "sms"
          ? `Mobile SMS OTP (${mfaChallenge.masked_target || ""})`
          : `Email 2FA Code (${mfaChallenge.masked_target || ""})`);
      card.innerHTML = `
        <form id="mfa-form" class="mfa-card" novalidate>
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
            <span class="round sm bg-indigo">${ic("shield-check", 18, 2)}</span>
            <div>
              <h2 style="margin:0;font-size:24px;">2-Step Verification</h2>
              <p class="sub" style="margin:2px 0 0">${esc(mLabel)}</p>
            </div>
          </div>
          ${mfaChallenge.method !== "totp" && typeof otpStatusBanner === "function" ? otpStatusBanner(mfaChallenge, "2-Step code sent") : ""}
          <label class="field">
            <span>Enter 6-digit code or backup recovery code</span>
            <span class="input">${ic("key", 18)}<input id="mfa-code" type="text" autocomplete="one-time-code" placeholder="123456 or ABCD-EFGH" required></span>
          </label>
          <p class="form-error" id="login-error" role="alert" hidden></p>
          <button class="btn btn-ink btn-full" id="mfa-verify" type="submit">Verify &amp; Sign in ${ic("arrow-right", 18, 2)}</button>
          <div class="otp-meta-row">
            ${mfaChallenge.method !== "totp" ? `<span class="fine" id="mfa-expiry-lbl"></span><button type="button" class="link-inline" id="mfa-resend">Resend OTP</button>` : `<span class="fine" style="margin:0">Use Google Authenticator, Authy, or a recovery code</span>`}
            <button type="button" class="link-inline" id="mfa-cancel">Use another account</button>
          </div>
        </form>`;
      if (mfaChallenge.method !== "totp") bindOtpCountdown(mfaChallenge, "#mfa-expiry-lbl", "#mfa-resend");
      const inp = $("#mfa-code", card);
      if (inp) inp.focus();
      $("#mfa-cancel", card).addEventListener("click", () => { mfaChallenge = null; drawCard(); });
      const resend = $("#mfa-resend", card);
      if (resend) {
        resend.addEventListener("click", async () => {
          const err = $("#login-error", card); if (err) err.hidden = true;
          try {
            const nextCh = await api("/api/auth/mfa/resend", { method: "POST", body: { challenge_id: mfaChallenge.challenge_id } });
            mfaChallenge = { ...nextCh, mfa_required: true, method: mfaChallenge.method, _issuedAt: Date.now() };
            drawCard();
            if (typeof pushSandboxOtpNotice === "function") pushSandboxOtpNotice(mfaChallenge);
            toast("Fresh 2-step OTP sent!", "good");
          } catch (e) { showLoginErr(e); }
        });
      }
      $("#mfa-form", card).addEventListener("submit", async (e) => {
        e.preventDefault();
        const err = $("#login-error", card), btn = $("#mfa-verify", card);
        err.hidden = true; btn.disabled = true;
        try {
          const user = await api("/api/auth/mfa/verify", { method: "POST", body: { challenge_id: mfaChallenge.challenge_id, code: $("#mfa-code", card).value.trim() } });
          finishSignIn(user);
        } catch (ex) { showLoginErr(ex); btn.disabled = false; }
      });
      return;
    }

    const tabsHtml = `
      <div class="auth-tabs seg" role="tablist" aria-label="Sign in method">
        <button type="button" data-auth-mode="password" class="${mode === "password" ? "on" : ""}">Password</button>
        <button type="button" data-auth-mode="otp" class="${mode === "otp" ? "on" : ""}">Email / Phone OTP</button>
        <button type="button" data-auth-mode="forgot" class="${mode === "forgot" ? "on" : ""}">Reset Password</button>
      </div>`;

    let mainFormHtml = "";
    if (mode === "password") {
      mainFormHtml = `
        <form id="login-form" novalidate>
          <h2>Sign in</h2>
          <p class="sub">Use your email, mobile number, Google, or 2-step verification.</p>
          ${tabsHtml}
          <label class="field"><span>Email or mobile number</span><span class="input">${ic("mail", 18)}<input id="email" type="text" inputmode="email" autocomplete="username" placeholder="you@example.com or 9876543210" required></span></label>
          <div class="field">
            <span class="field-top"><label for="password">Password</label><button type="button" class="link-inline" id="open-forgot">Forgot password?</button></span>
            <span class="input">${ic("lock", 18)}<input id="password" type="password" autocomplete="current-password" placeholder="Your password" required><button type="button" class="icon-btn ghost" id="show-pw" aria-label="Show password">${ic("eye", 18)}</button></span>
          </div>
          <p class="form-error" id="login-error" role="alert" hidden></p>
          <button class="btn btn-ink btn-full" id="login-go" type="submit">Sign in ${ic("arrow-right", 18, 2)}</button>
          <button class="btn btn-google btn-full" id="google-signin" type="button">${GOOGLE_G_SVG} Continue with Google</button>
        </form>`;
    } else if (mode === "otp") {
      const isSms = otpChannel === "sms";
      mainFormHtml = `
        <form id="otp-form" novalidate>
          <h2>OTP Sign in</h2>
          <p class="sub">Select Email or Phone Number to receive a fresh 6-digit verification code.</p>
          ${tabsHtml}
          ${otpChallenge ? "" : channelToggleHtml(otpChannel)}
          <label class="field">
            <span>${isSms ? "Registered 10-digit mobile (+91)" : "Registered email address"}</span>
            <span class="input">${ic(isSms ? "phone" : "mail", 18)}<input id="otp-identity" type="${isSms ? "tel" : "email"}" inputmode="${isSms ? "tel" : "email"}" value="${esc(otpChallenge ? (otpChallenge._identity || "") : "")}" placeholder="${isSms ? "+91 98765 00002" : "you@example.com"}" required ${otpChallenge ? "readonly" : ""}></span>
          </label>
          ${otpChallenge ? `
            ${typeof otpStatusBanner === "function" ? otpStatusBanner(otpChallenge, "Sign-in OTP sent") : ""}
            <label class="field"><span>Enter 6-digit OTP code</span><span class="input">${ic("key", 18)}<input id="otp-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="Enter 6-digit OTP from ${isSms ? "SMS" : "email"}" required></span></label>
            <p class="form-error" id="login-error" role="alert" hidden></p>
            <button class="btn btn-ink btn-full" id="otp-verify" type="submit">Verify OTP &amp; Sign in ${ic("arrow-right", 18, 2)}</button>
            <div class="otp-meta-row">
              <span class="fine" id="otp-expiry-lbl"></span>
              <div style="display:flex;gap:12px;align-items:center;">
                <button type="button" class="link-inline" id="otp-resend">Resend OTP</button>
                <button type="button" class="link-inline" id="otp-reset">Change</button>
              </div>
            </div>
          ` : `
            <div class="otp-status-banner" id="fb-email-status" role="status" hidden></div>
            <p class="form-error" id="login-error" role="alert" hidden></p>
            <button class="btn btn-ink btn-full" id="otp-send" type="submit">Send ${isSms ? "SMS" : "Email"} OTP ${ic("send", 17, 2)}</button>
          `}
          <button class="btn btn-google btn-full" id="google-signin" type="button" style="margin-top:10px;">${GOOGLE_G_SVG} Continue with Google</button>
        </form>`;
    } else {
      const isSms = forgotChannel === "sms";
      mainFormHtml = `
        <form id="forgot-form" novalidate>
          <h2>Reset Password</h2>
          <p class="sub">Select Email or Phone Number to receive your verification OTP and set a new password.</p>
          ${tabsHtml}
          ${forgotChallenge ? "" : channelToggleHtml(forgotChannel)}
          <label class="field">
            <span>${isSms ? "Account mobile number (+91)" : "Account email address"}</span>
            <span class="input">${ic(isSms ? "phone" : "mail", 18)}<input id="fp-identity" type="${isSms ? "tel" : "email"}" inputmode="${isSms ? "tel" : "email"}" value="${esc(forgotChallenge ? (forgotChallenge._identity || "") : "")}" placeholder="${isSms ? "+91 98765 00002" : "you@example.com"}" required ${forgotChallenge ? "readonly" : ""}></span>
          </label>
          ${forgotChallenge ? `
            ${typeof otpStatusBanner === "function" ? otpStatusBanner(forgotChallenge, "Reset OTP sent") : ""}
            <label class="field"><span>6-digit verification code</span><span class="input">${ic("key", 18)}<input id="fp-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="Enter 6-digit OTP from ${isSms ? "SMS" : "email"}" required></span></label>
            <label class="field"><span>New password (10+ characters)</span><span class="input">${ic("lock", 18)}<input id="fp-new-pw" type="password" minlength="10" placeholder="At least 10 characters" required></span></label>
            <p class="form-error" id="login-error" role="alert" hidden></p>
            <button class="btn btn-ink btn-full" id="fp-submit" type="submit">Reset Password &amp; Sign in ${ic("arrow-right", 18, 2)}</button>
            <div class="otp-meta-row">
              <span class="fine" id="fp-expiry-lbl"></span>
              <div style="display:flex;gap:12px;align-items:center;">
                <button type="button" class="link-inline" id="fp-resend">Resend OTP</button>
                <button type="button" class="link-inline" id="fp-cancel">Start over</button>
              </div>
            </div>
          ` : `
            <div class="otp-status-banner" id="fb-email-status" role="status" hidden></div>
            <p class="form-error" id="login-error" role="alert" hidden></p>
            <button class="btn btn-ink btn-full" id="fp-send" type="submit">Send ${isSms ? "SMS" : "Email"} Reset OTP ${ic("send", 17, 2)}</button>
          `}
        </form>`;
    }

    card.innerHTML = `
      ${mainFormHtml}
      <div class="new-here"><a class="new-card" href="#/setup"><span class="round sm bg-indigo">${ic("building", 16, 2)}</span><span><b>New workplace</b><small>For owners</small></span>${ic("chevron-right", 16)}</a><a class="new-card" href="#/join"><span class="round sm bg-indigo">${ic("ticket", 16, 2)}</span><span><b>Join with a code</b><small>For your team</small></span>${ic("chevron-right", 16)}</a></div>
      <div id="demo-wrap"${authOpts.demo === false ? " hidden" : ""}>
        <div class="divider"><span>Try a test account (Password, OTP or Google)</span></div>
        <div class="test-accounts">${TEST_ACCOUNTS.map(([e, p, n, d, i], k) => `<button type="button" class="test-acc" data-k="${k}"><span class="round sm bg-indigo">${ic(i, 16, 2)}</span><span><b>${n}</b><small>${d}</small></span></button>`).join("")}</div>
      </div>
      <p class="fine">All workers here are fictional. Test accounts work only when demo mode is enabled.${window.WORKCHECK_STATIC_DATA ? " Running in browser demo mode." : ""} <button type="button" class="link-inline" id="login-privacy">Privacy &amp; DPDP Notice</button></p>`;

    $$("[data-auth-mode]", card).forEach((b) => b.addEventListener("click", () => {
      mode = b.dataset.authMode;
      drawCard();
    }));
    const privBtn = $("#login-privacy", card);
    if (privBtn && window.openLegalModal) privBtn.addEventListener("click", () => openLegalModal("privacy"));
    const googleBtn = $("#google-signin", card);
    if (googleBtn) googleBtn.addEventListener("click", openGoogleChooser);
    $$("[data-open-gw]", card).forEach((b) => b.addEventListener("click", () => {
      if (typeof openGatewayModal === "function") openGatewayModal(() => drawCard());
    }));

    $$(".test-acc", card).forEach((b) => b.addEventListener("click", async () => {
      const [email, password] = TEST_ACCOUNTS[Number(b.dataset.k)];
      mode = "password";
      drawCard();
      $("#email", card).value = email;
      $("#password", card).value = password;
      const err = $("#login-error", card), btn = $("#login-go", card);
      err.hidden = true; btn.disabled = true;
      try {
        const res = await api("/api/auth/login", { method: "POST", body: { email, password } });
        if (res && res.mfa_required) {
          mfaChallenge = { ...res, _issuedAt: Date.now() };
          drawCard();
          if (typeof pushSandboxOtpNotice === "function") pushSandboxOtpNotice(mfaChallenge);
        } else finishSignIn(res);
      } catch (ex) { showLoginErr(ex); btn.disabled = false; }
    }));

    if (mode === "password") {
      const forgotLink = $("#open-forgot", card);
      if (forgotLink) forgotLink.addEventListener("click", () => { mode = "forgot"; drawCard(); });
      $("#show-pw", card).addEventListener("click", (e) => {
        const input = $("#password", card), show = input.type === "password";
        input.type = show ? "text" : "password";
        e.currentTarget.innerHTML = ic(show ? "eye-off" : "eye", 18);
        e.currentTarget.setAttribute("aria-label", show ? "Hide password" : "Show password");
      });
      $("#login-form", card).addEventListener("submit", async (e) => {
        e.preventDefault();
        const err = $("#login-error", card), btn = $("#login-go", card);
        err.hidden = true; btn.disabled = true;
        try {
          const res = await api("/api/auth/login", { method: "POST", body: { email: $("#email", card).value, password: $("#password", card).value } });
          if (res && res.mfa_required) {
            mfaChallenge = { ...res, _issuedAt: Date.now() };
            drawCard();
            if (typeof pushSandboxOtpNotice === "function") pushSandboxOtpNotice(mfaChallenge);
          } else finishSignIn(res);
        } catch (ex) { showLoginErr(ex); btn.disabled = false; }
      });
    } else if (mode === "otp") {
      $$("[data-otp-ch]", card).forEach((b) => b.addEventListener("click", () => { otpChannel = b.dataset.otpCh; drawCard(); }));
      if (otpChallenge) bindOtpCountdown(otpChallenge, "#otp-expiry-lbl", "#otp-resend");
      const otpReset = $("#otp-reset", card);
      if (otpReset) otpReset.addEventListener("click", () => { otpChallenge = null; drawCard(); });
      const otpResend = $("#otp-resend", card);
      if (otpResend) {
        otpResend.addEventListener("click", async () => {
          const err = $("#login-error", card); if (err) err.hidden = true;
          try {
            const res = await api("/api/auth/otp/login-request", { method: "POST", body: { identity: otpChallenge._identity, channel: otpChannel } });
            res._identity = otpChallenge._identity;
            res._issuedAt = Date.now();
            otpChallenge = res;
            drawCard();
            if (typeof pushSandboxOtpNotice === "function") pushSandboxOtpNotice(res);
            toast(`Fresh OTP sent via ${otpChannel.toUpperCase()}!`, "good");
          } catch (ex) { showLoginErr(ex); }
        });
      }
      $("#otp-form", card).addEventListener("submit", async (e) => {
        e.preventDefault();
        const err = $("#login-error", card); err.hidden = true;
        if (!otpChallenge) {
          const btn = $("#otp-send", card), ident = $("#otp-identity", card).value.trim();
          btn.disabled = true;
          try {
            if (shouldUseFirebaseEmail(otpChannel, ident)) {
              await WC_FIREBASE.sendEmailSignInLink(ident);
              showFbStatusBanner("Sign-in verification link sent", ident);
              toast(`Real Firebase sign-in link sent to ${ident}!`, "good");
              btn.disabled = false;
              return;
            }
            const res = await api("/api/auth/otp/login-request", { method: "POST", body: { identity: ident, channel: otpChannel } });
            res._identity = ident;
            res._issuedAt = Date.now();
            otpChallenge = res;
            drawCard();
            if (typeof pushSandboxOtpNotice === "function") pushSandboxOtpNotice(res);
            toast(res.fallback_note || `OTP sent to ${res.masked_target}!`, res.fallback_note ? "" : "good");
          } catch (ex) { showLoginErr(ex); btn.disabled = false; }
        } else {
          const btn = $("#otp-verify", card); btn.disabled = true;
          try {
            const res = await api("/api/auth/otp/login-verify", { method: "POST", body: { challenge_id: otpChallenge.challenge_id, code: $("#otp-code", card).value.trim() } });
            otpChallenge = null;
            if (res && res.mfa_required) {
              mfaChallenge = { ...res, _issuedAt: Date.now() };
              drawCard();
              if (typeof pushSandboxOtpNotice === "function") pushSandboxOtpNotice(mfaChallenge);
            } else finishSignIn(res);
          } catch (ex) { showLoginErr(ex); btn.disabled = false; }
        }
      });
    } else {
      $$("[data-otp-ch]", card).forEach((b) => b.addEventListener("click", () => { forgotChannel = b.dataset.otpCh; drawCard(); }));
      if (forgotChallenge) bindOtpCountdown(forgotChallenge, "#fp-expiry-lbl", "#fp-resend");
      const fpCancel = $("#fp-cancel", card);
      if (fpCancel) fpCancel.addEventListener("click", () => { forgotChallenge = null; drawCard(); });
      const fpResend = $("#fp-resend", card);
      if (fpResend) {
        fpResend.addEventListener("click", async () => {
          const err = $("#login-error", card); if (err) err.hidden = true;
          try {
            const res = await api("/api/auth/forgot/request", { method: "POST", body: { identity: forgotChallenge._identity, channel: forgotChannel } });
            res._identity = forgotChallenge._identity;
            res._issuedAt = Date.now();
            forgotChallenge = res;
            drawCard();
            if (typeof pushSandboxOtpNotice === "function") pushSandboxOtpNotice(res);
            toast(`Fresh reset OTP sent via ${forgotChannel.toUpperCase()}!`, "good");
          } catch (ex) { showLoginErr(ex); }
        });
      }
      $("#forgot-form", card).addEventListener("submit", async (e) => {
        e.preventDefault();
        const err = $("#login-error", card); err.hidden = true;
        if (!forgotChallenge) {
          const btn = $("#fp-send", card), ident = $("#fp-identity", card).value.trim();
          btn.disabled = true;
          try {
            if (shouldUseFirebaseEmail(forgotChannel, ident)) {
              const fbRes = await WC_FIREBASE.sendPasswordResetOrSignInLink(ident);
              const title = fbRes && fbRes.mode === "email_link"
                ? "Email sign-in & verification link sent"
                : "Password reset email sent";
              showFbStatusBanner(title, ident);
              toast(fbRes && fbRes.mode === "email_link"
                ? `No Firebase password set yet — sent sign-in link to ${ident}!`
                : `Firebase password reset email sent to ${ident}!`, "good");
              btn.disabled = false;
              return;
            }
            const res = await api("/api/auth/forgot/request", { method: "POST", body: { identity: ident, channel: forgotChannel } });
            res._identity = ident;
            res._issuedAt = Date.now();
            forgotChallenge = res;
            drawCard();
            if (typeof pushSandboxOtpNotice === "function") pushSandboxOtpNotice(res);
            toast(res.fallback_note || `Reset OTP sent to ${res.masked_target}!`, res.fallback_note ? "" : "good");
          } catch (ex) { showLoginErr(ex, ident); btn.disabled = false; }
        } else {
          const btn = $("#fp-submit", card); btn.disabled = true;
          try {
            const res = await api("/api/auth/forgot/reset", {
              method: "POST",
              body: { challenge_id: forgotChallenge.challenge_id, code: $("#fp-code", card).value.trim(), new_password: $("#fp-new-pw", card).value },
            });
            forgotChallenge = null;
            toast("Password reset cleanly!", "good");
            finishSignIn(res);
          } catch (ex) { showLoginErr(ex); btn.disabled = false; }
        }
      });
    }
  };

  drawCard();
  if (window.WC_FIREBASE && WC_FIREBASE.isConfigured()) {
    WC_FIREBASE.consumeRedirectOrEmailLink().then(async (fbRes) => {
      if (!fbRes || !fbRes.idToken) return;
      const res = await api("/api/auth/google", { method: "POST", body: { firebase_id_token: fbRes.idToken } });
      if (res && res.mfa_required) {
        mfaChallenge = { ...res, _issuedAt: Date.now() };
        drawCard();
        if (typeof pushSandboxOtpNotice === "function") pushSandboxOtpNotice(mfaChallenge);
      } else {
        toast("Signed in with Google / Email verification!", "good");
        finishSignIn(res);
      }
    }).catch((ex) => showLoginErr(ex));
  }
  api("/api/auth/options").then((opts) => {
    if (opts) {
      authOpts = opts;
      const wrap = $("#demo-wrap", card);
      if (wrap) wrap.hidden = (opts.demo === false);
    }
  }).catch(() => { });
}
