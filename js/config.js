/* connectION — runtime configuration.
 * CATALOG_URL: one-line switch for the product database location.
 *   Later: "https://ion-visual.com/<hidden-path>/catalog.json"
 *   (that server must send  Access-Control-Allow-Origin: *  or the GitHub Pages origin).
 *   Override at runtime with  ?catalog=<url>  in the app link.
 * APP_VERSION: shown on the splash and compared against version.json on startup.
 *   Bump it together with version.json and the VERSION constant in sw.js on every release. */
window.IVS_CONFIG = {
  APP_NAME: "connectION",
  APP_VERSION: "1.1.1",
  CATALOG_URL: "data/catalog.json",
  VERSION_URL: "version.json",
  CACHE_KEY: "ivs.catalog.v1"
};
