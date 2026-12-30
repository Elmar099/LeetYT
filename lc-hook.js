// Runs in leetcode.com's own page context (MAIN world) at document_start.
// Watches the page's network calls for Submit results only (Run is ignored)
// and passes them to lc-content.js with window.postMessage.
(() => {
  if (window.__leetlockHooked) return;
  window.__leetlockHooked = true;

  const SUBMIT_RE = /\/problems\/([^/]+)\/submit\/?(\?|$)/;
  // Submit results use numeric ids; Run uses ids like "runcode_..." on the same URL.
  const CHECK_RE = /\/submissions\/detail\/(\d+)\/(?:v2\/)?check\/?(\?|$)/;
  const idToSlug = new Map();
  const reported = new Set();

  function slugFromPage() {
    const m = location.pathname.match(/\/problems\/([^/]+)/);
    return m ? m[1] : "";
  }

  function handle(url, data) {
    if (!url || !data || typeof data !== "object") return;
    const sub = url.match(SUBMIT_RE);
    if (sub) {
      const id = data.submission_id ?? data.submissionId;
      if (id != null) idToSlug.set(String(id), sub[1]);
      return;
    }
    const chk = url.match(CHECK_RE);
    if (!chk) return;
    const id = chk[1];
    if (data.state !== "SUCCESS" || data.status_code == null || reported.has(id)) return;
    reported.add(id);
    window.postMessage({
      source: "leetlock",
      type: "submissionResult",
      id,
      slug: idToSlug.get(id) || data.question_slug || slugFromPage(),
      accepted: Number(data.status_code) === 10,
      statusMsg: data.status_msg || (Number(data.status_code) === 10 ? "Accepted" : "Not accepted")
    }, location.origin);
  }

  const urlOf = (input) => (typeof input === "string" ? input : input && input.url) || "";

  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    const p = origFetch.apply(this, arguments);
    const url = urlOf(input);
    if (SUBMIT_RE.test(url) || CHECK_RE.test(url)) {
      p.then((res) => res.clone().json().then((d) => handle(res.url || url, d)).catch(() => {})).catch(() => {});
    }
    return p;
  };

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__leetlockUrl = String(url);
    return origOpen.apply(this, arguments);
  };
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function () {
    const url = this.__leetlockUrl || "";
    if (SUBMIT_RE.test(url) || CHECK_RE.test(url)) {
      this.addEventListener("load", () => {
        try {
          const d = this.responseType === "json" ? this.response : JSON.parse(this.responseText);
          handle(this.responseURL || url, d);
        } catch (e) { /* not JSON */ }
      });
    }
    return origSend.apply(this, arguments);
  };
})();
