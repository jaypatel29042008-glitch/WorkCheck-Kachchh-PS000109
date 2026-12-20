"use strict";
/* Optional public gateway defaults for static GitHub Pages OTP delivery.
   NEVER commit private SMTP passwords, Twilio/Resend secrets, or admin tokens here.
   Deploy workcheck_platform/integrations/google_apps_script_otp.gs under your Google account
   (or domain-restricted EmailJS / Cloudflare Worker SMS relay) and set the public URL/IDs here
   or save them in-browser via "Connect Email / SMS OTP". */
window.WORKCHECK_GATEWAY_CONFIG = window.WORKCHECK_GATEWAY_CONFIG || {
  appsScriptUrl: "",
  appsScriptSmsEnabled: false,
  emailjsServiceId: "",
  emailjsTemplateId: "",
  emailjsPublicKey: "",
  smsWebhookUrl: "",
  firebaseConfig: {
    apiKey: "AIzaSyDAfuM_BnYg3fIdY1jyNe9yH3Vk7L1qFxc",
    authDomain: "wc-kachchh-26jp.firebaseapp.com",
    projectId: "wc-kachchh-26jp",
    storageBucket: "wc-kachchh-26jp.firebasestorage.app",
    messagingSenderId: "364105797973",
    appId: "1:364105797973:web:eb3c171274610d01b41fdc",
    measurementId: "G-9715LTXPKD",
  },
};
window.WORKCHECK_FIREBASE_CONFIG = window.WORKCHECK_FIREBASE_CONFIG || window.WORKCHECK_GATEWAY_CONFIG.firebaseConfig;
