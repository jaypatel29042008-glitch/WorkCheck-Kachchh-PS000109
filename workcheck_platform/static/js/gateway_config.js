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
};
