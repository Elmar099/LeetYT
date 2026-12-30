// Runs on leetcode.com. Gets Submit results from lc-hook.js, pops the cat up in the
// middle of the screen, and tells the background so solving the daily unlocks YouTube.

const seen = new Set();
let hideTimer = null;
let removeTimer = null;

function catLayer() {
  let host = document.getElementById("leetyt-cat-host");
  if (host) return host.shadowRoot;
  host = document.createElement("div");
  host.id = "leetyt-cat-host";
  host.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none;display:grid;place-items:center;";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      .cat { display:block; height:min(50vh, 360px); width:auto;
             filter: drop-shadow(0 14px 28px rgba(0,0,0,.4));
             animation: pop .3s cubic-bezier(.2,1.4,.4,1) both; }
      .cat.out { animation: fade .6s ease forwards; }
      @keyframes pop { from { opacity:0; transform: scale(.6) } to { opacity:1; transform: scale(1) } }
      @keyframes fade { from { opacity:1 } to { opacity:0 } }
    </style>
    <div id="slot"></div>`;
  document.documentElement.appendChild(host);
  return root;
}

function showCat(accepted) {
  const slot = catLayer().getElementById("slot");
  clearTimeout(hideTimer);
  clearTimeout(removeTimer);
  slot.innerHTML = leetlockCatSVG(accepted);
  const img = slot.firstElementChild;
  img.classList.add("cat");
  hideTimer = setTimeout(() => img.classList.add("out"), 3000);
  removeTimer = setTimeout(() => { if (img.isConnected) img.remove(); }, 3700);
}

// Tell the background when you open a problem, so the 30-minute timer can start.
// LeetCode is a single-page app, so watch for in-page navigation too.
let lastSlug = "";
function reportProblem() {
  const m = location.pathname.match(/^\/problems\/([^/]+)/);
  const slug = m ? m[1] : "";
  if (!slug || slug === lastSlug) return;
  lastSlug = slug;
  try { chrome.runtime.sendMessage({ type: "problemOpened", slug }).catch(() => {}); } catch (e) { /* extension reloaded */ }
}
reportProblem();
setInterval(reportProblem, 1500);

window.addEventListener("message", async (e) => {
  if (e.source !== window || !e.data || e.data.source !== "leetlock" || e.data.type !== "submissionResult") return;
  const { id, slug, accepted } = e.data;
  if (seen.has(id)) return;
  seen.add(id);

  try {
    const { settings } = await chrome.storage.local.get("settings");
    if (!settings || settings.showCat !== false) showCat(accepted);
    await chrome.runtime.sendMessage({ type: "submissionResult", slug, accepted });
  } catch (err) {
    // The extension was reloaded since this tab opened; refresh the tab to reconnect.
  }
});
