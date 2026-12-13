// Public-only configuration for the Cloudflare Worker.
// Cloudflare TURNSTILE_SITE_KEY is a public widget identifier, not a secret.
// Add the sitekey after creating the widget for valentinvolkov.github.io.
// Never put recipient/sender addresses or API credentials here.
window.MAX_LEAD_CONFIG = Object.freeze({
  endpoint: "https://maxremont-leads.studia182.workers.dev/api/lead",
  turnstileSiteKey: "0x4AAAAAAGs4gnXkXWT14g35"
});
