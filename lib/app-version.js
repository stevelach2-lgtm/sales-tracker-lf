// Decides when a running page should offer a refresh. The page remembers the
// version baked into its HTML and compares it with version.json.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AppVersion = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  var CHECK_MS = 5 * 60 * 1000;
  var BANNER_TEXT = 'A new version of the app is available. Tap to refresh.';

  function clean(value) {
    return String(value == null ? '' : value).trim();
  }

  // "dev" is the local copy. A blank version is not a deploy we can compare.
  function shouldOfferUpdate(loaded, remote) {
    var here = clean(loaded);
    var there = clean(remote);
    if (!here || !there || here === 'dev' || there === 'dev') return false;
    return here !== there;
  }

  function refreshUrl(href, version) {
    var url = new URL(String(href || '/'), 'https://sales-tracker-lf.vercel.app');
    var stamp = clean(version) || String(Date.now());
    url.searchParams.set('v', stamp);
    return url.toString();
  }

  // A waiting worker means an update is installed but not controlling the page.
  // The tap sends SKIP_WAITING. The worker calls clients.claim() when it activates.
  function serviceWorkerPlan(registration) {
    var waiting = registration && registration.waiting;
    if (!waiting) return { update: false, skipWaiting: false };
    return { update: true, skipWaiting: true };
  }

  function stampHtml(html, version) {
    var stamp = clean(version);
    if (!stamp || stamp === 'dev') return String(html || '');
    var out = String(html || '').replace(
      /<meta name="app-version" content="[^"]*">/,
      '<meta name="app-version" content="' + stamp + '">'
    );
    return out.replace(/(<script src="lib\/[^"?]+)(?:\?[^"]*)?(")/g, '$1?v=' + stamp + '$2');
  }

  return {
    CHECK_MS: CHECK_MS,
    BANNER_TEXT: BANNER_TEXT,
    shouldOfferUpdate: shouldOfferUpdate,
    refreshUrl: refreshUrl,
    serviceWorkerPlan: serviceWorkerPlan,
    stampHtml: stampHtml
  };
});
