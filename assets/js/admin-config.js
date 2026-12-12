// Public-only configuration for the Google Sign-In admin UI.
// Once Cloudflare deploys, set apiBase to the *actual* https://...workers.dev URL.
// This file must never contain a Google service-account key or Cloudflare API token.
window.MAX_ADMIN_CONFIG = {
  apiBase: "https://maxremont-admin-api.studia182.workers.dev", // Live Cloudflare Worker.
  googleClientId: "1041139105265-r3cq5duul08v4e1u0bc7ns8lbejuvint.apps.googleusercontent.com"
};
