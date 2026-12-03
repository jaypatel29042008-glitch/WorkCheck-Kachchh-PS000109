"use strict";
/* WorkCheck Kachchh — Live Firebase Auth Bridge (Google OAuth + Email Sign-In Link + Password Reset)
   Uses locally vendored firebase-app-compat & firebase-auth-compat with official Identity Toolkit endpoints. */
(function () {
  const EMAIL_LINK_KEY = "wc_fb_pending_email";

  function getConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem("wc_firebase_config") || "null");
      if (saved && saved.apiKey && saved.projectId) return saved;
    } catch { /* ignore */ }
    const gw = window.WORKCHECK_GATEWAY_CONFIG || {};
    return window.WORKCHECK_FIREBASE_CONFIG || gw.firebaseConfig || null;
  }

  function isConfigured() {
    const cfg = getConfig();
    return Boolean(cfg && cfg.apiKey && cfg.projectId);
  }

  function isPlaceholderEmail(email) {
    return /@(?:.+\.)?(demo|test|example|invalid|localhost)$/i.test(String(email || "").trim());
  }

  function hasLiveEmailOtpRelay(providers) {
    if (providers && providers.email_live) return true;
    const base = window.WORKCHECK_GATEWAY_CONFIG || {};
    let stored = {};
    try {
      stored = JSON.parse(localStorage.getItem("wc_gateway_config") || "{}") || {};
    } catch { /* ignore */ }
    const apps = String(stored.appsScriptUrl ?? base.appsScriptUrl ?? "").trim();
    const ejsSvc = String(stored.emailjsServiceId ?? base.emailjsServiceId ?? "").trim();
    const ejsTpl = String(stored.emailjsTemplateId ?? base.emailjsTemplateId ?? "").trim();
    const ejsPub = String(stored.emailjsPublicKey ?? base.emailjsPublicKey ?? "").trim();
    const apiBase = String(stored.apiBase ?? "").trim();
    return Boolean(apps || apiBase || (ejsSvc && ejsTpl && ejsPub && !ejsSvc.startsWith("service_your") && !ejsTpl.startsWith("template_your") && !ejsPub.startsWith("your_")));
  }

  function ensureAuth() {
    const cfg = getConfig();
    if (!cfg || !cfg.apiKey || !cfg.projectId) {
      throw new Error("Firebase configuration is missing.");
    }
    if (!window.firebase || typeof window.firebase.auth !== "function") {
      throw new Error("Firebase Auth SDK is still loading. Refresh the page and try again.");
    }
    const initCfg = {
      apiKey: cfg.apiKey,
      authDomain: cfg.authDomain || `${cfg.projectId}.firebaseapp.com`,
      projectId: cfg.projectId,
      appId: cfg.appId || undefined,
    };
    const existing = (window.firebase.apps || []).find((a) => a && a.options && a.options.projectId === cfg.projectId);
    const app = existing || ((window.firebase.apps && window.firebase.apps.length) ? window.firebase.apps[0] : window.firebase.initializeApp(initCfg));
    return { app, auth: app.auth(), cfg: initCfg };
  }

  async function signInWithGoogle() {
    const { auth } = ensureAuth();
    const provider = new window.firebase.auth.GoogleAuthProvider();
    provider.addScope("email");
    provider.addScope("profile");
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      const cred = await auth.signInWithPopup(provider);
      const idToken = await cred.user.getIdToken(true);
      return {
        idToken,
        email: cred.user.email || "",
        name: cred.user.displayName || "",
        emailVerified: Boolean(cred.user.emailVerified),
      };
    } catch (err) {
      const code = err && err.code ? String(err.code) : "";
      if (code === "auth/popup-blocked") {
        await auth.signInWithRedirect(provider);
        return { redirected: true };
      }
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        throw new Error("Google sign-in popup was closed before completing.");
      }
      if (code === "auth/unauthorized-domain") {
        throw new Error(`Add ${window.location.hostname} under Firebase Console → Authentication → Settings → Authorized domains.`);
      }
      throw new Error((err && err.message) || "Google sign-in failed.");
    }
  }

  async function consumeRedirectOrEmailLink() {
    if (!isConfigured() || !window.firebase || typeof window.firebase.auth !== "function") return null;
    const { auth } = ensureAuth();
    const href = window.location.href;
    if (auth.isSignInWithEmailLink(href)) {
      let email = "";
      try { email = localStorage.getItem(EMAIL_LINK_KEY) || ""; } catch { /* ignore */ }
      if (!email) {
        email = window.prompt("Confirm the email address you used to request this WorkCheck sign-in link:") || "";
      }
      email = email.trim();
      if (!email) return null;
      const cred = await auth.signInWithEmailLink(email, href);
      try { localStorage.removeItem(EMAIL_LINK_KEY); } catch { /* ignore */ }
      try {
        const cleanUrl = `${window.location.origin}${window.location.pathname}${window.location.hash || "#/"}`;
        window.history.replaceState({}, document.title, cleanUrl);
      } catch { /* ignore */ }
      const idToken = await cred.user.getIdToken(true);
      return {
        source: "email_link",
        idToken,
        email: cred.user.email || email,
        name: cred.user.displayName || "",
        emailVerified: true,
      };
    }
    try {
      const redir = await auth.getRedirectResult();
      if (redir && redir.user) {
        const idToken = await redir.user.getIdToken(true);
        return {
          source: "google_redirect",
          idToken,
          email: redir.user.email || "",
          name: redir.user.displayName || "",
          emailVerified: Boolean(redir.user.emailVerified),
        };
      }
    } catch { /* ignore */ }
    return null;
  }

  async function sendEmailSignInLink(email) {
    const clean = String(email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
      throw new Error("Enter a valid email address.");
    }
    const { auth } = ensureAuth();
    const continueUrl = `${window.location.origin}${window.location.pathname}`;
    await auth.sendSignInLinkToEmail(clean, { url: continueUrl, handleCodeInApp: true });
    try { localStorage.setItem(EMAIL_LINK_KEY, clean); } catch { /* ignore */ }
    return { ok: true, email: clean };
  }

  async function sendPasswordResetEmail(email) {
    const clean = String(email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
      throw new Error("Enter a valid email address.");
    }
    const { auth } = ensureAuth();
    await auth.sendPasswordResetEmail(clean);
    return { ok: true, email: clean };
  }

  window.WC_FIREBASE = {
    getConfig,
    isConfigured,
    isPlaceholderEmail,
    hasLiveEmailOtpRelay,
    signInWithGoogle,
    consumeRedirectOrEmailLink,
    sendEmailSignInLink,
    sendPasswordResetEmail,
  };
})();
