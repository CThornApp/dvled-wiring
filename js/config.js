/* connectION — runtime configuration.
 * CATALOG_URL: product database location. Hosted at
 *   https://chasthornhill.com/_connection/catalog.json
 *   (CORS allows https://cthornapp.github.io; X-Robots-Tag: noindex).
 *   Override at runtime with  ?catalog=<url>  in the app link.
 *   If the hosted file is unreachable, the app falls back to the last
 *   cached copy, then to the bundled data/catalog.json.
 * APP_VERSION: shown on the splash and compared against version.json on startup.
 *   Bump it together with version.json and the VERSION constant in sw.js on every release. */
window.IVS_CONFIG = {
  APP_NAME: "connectION",
  APP_VERSION: "1.4.2",
  CATALOG_URL: "https://chasthornhill.com/_connection/catalog.json",
  VERSION_URL: "version.json",
  CACHE_KEY: "ivs.catalog.v1",
  /* Power basis defaults. UI offers 120 V / 208 V only; breakerAmps is plumbed through every engine and export
   * so a future 30 A selector is just another control writing state.breakerAmps. */
  POWER: { DEFAULT_VOLTS: 120, VOLTS: [120, 208], DEFAULT_BREAKER_A: 20, BREAKER_A: [20], NEC_FACTOR: 0.8 },
  /* Sytewise launch-and-return (js/sytewise.js). The planner activates "Save to Fixture" only when the
   * https returnUrl's host (hostname:port) is listed here and lmid > 0 && fixid > 0. */
  SYTEWISE: { ALLOWED_HOSTS: ["admin.sytewise:8890", "admin.litmp.com", "admin.mapalight.com", "admin.sytewise.com"] }
};
