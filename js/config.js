/* One-line switch for the product database location.
 * Later: point to e.g. "https://ion-visual.com/<hidden-path>/catalog.json"
 * (that server must send  Access-Control-Allow-Origin: *  or the GitHub Pages origin).
 * Override at runtime with  ?catalog=<url>  in the app link. */
window.IVS_CONFIG = {
  CATALOG_URL: "data/catalog.json",
  CACHE_KEY: "ivs.catalog.v1"
};
