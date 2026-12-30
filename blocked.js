const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);
let settings = null;
let unlocking = false; // set while this page is handling its own unlock

// The redirect rule puts the original YouTube URL after the #.
function returnUrl() {
  const raw = location.hash.slice(1);
  return /^https?:\/\/([a-z0-9-]+\.)*(youtube\.com|youtu\.be)(\/|$)/i.test(raw) ? raw : "https://www.youtube.com/";
}

function untilText(ms) {
  const d = new Date(ms);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const sameDay = d.toDateString() === new Date().toDateString();
  return `${time}${sameDay ? " today" : " tomorrow"}`;
}

function showMsg(text, kind) {
  $("msg").textContent = text;
  $("msg").className = "msg " + (kind || "");
}

let timerInterval = null;
function renderTimer(status) {
  clearInterval(timerInterval);
  const el = $("timer");
  if (!status.settings.giveUpVideo) { el.textContent = ""; return; }
  if (!status.giveUpAt) { el.textContent = "⏱ You'll have 30 minutes once you open the problem."; return; }
  const tick = () => {
    const left = status.giveUpAt - Date.now();
    if (left <= 0) { el.textContent = "⏱ Time's up."; clearInterval(timerInterval); return; }
    const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
    el.textContent = `⏱ ${m}:${String(s).padStart(2, "0")} left before the video plays`;
  };
  tick();
  timerInterval = setInterval(tick, 1000);
}

function renderChallenge(c, unlockUntil) {
  $("label").textContent = c.mode === "random" ? `Today's random ${c.difficulty} problem` : "Today's daily problem";
  $("title").textContent = c.title;
  $("difficulty").textContent = c.difficulty;
  $("difficulty").className = "badge " + c.difficulty;
  $("reward").textContent = `Unlocks YouTube until ${untilText(unlockUntil)}`;
  $("open").href = `https://leetcode.com/problems/${c.slug}/`;
  $("loading").classList.add("hidden");
  $("loadError").classList.add("hidden");
  $("challenge").classList.remove("hidden");
}

async function load() {
  const status = await send({ type: "getStatus" });
  settings = status.settings;
  if (status.unlocked) {
    location.replace(returnUrl());
    return;
  }
  $("streak").textContent = status.streak ? `🔥 ${status.streak}-day streak` : "";
  $("setup").style.display = status.username ? "none" : "block";

  $("loading").classList.remove("hidden");
  const r = await send({ type: "getChallenge" });
  if (!r.ok) {
    $("loading").classList.add("hidden");
    $("loadErrorText").textContent = r.error;
    $("loadError").classList.remove("hidden");
    return;
  }
  renderChallenge(r.challenge, status.unlockUntil);
  renderTimer(await send({ type: "getStatus" }));
}

async function celebrate(result) {
  $("winSmall").textContent = `YouTube unlocked until ${untilText(result.unlockUntil)}` +
    (result.streak > 1 ? ` · 🔥 ${result.streak}-day streak` : "");
  $("win").classList.add("show");
  const soundMs = await playSuccessSound(settings && settings.sound);
  const wait = Math.max(2600, soundMs + 300);
  setTimeout(() => location.replace(returnUrl()), wait);
}

$("verify").addEventListener("click", async () => {
  const btn = $("verify");
  btn.disabled = true;
  unlocking = true;
  showMsg("Checking your LeetCode submissions…");
  const r = await send({ type: "verify" });
  btn.disabled = false;
  if (r.ok) {
    showMsg("Accepted ✓", "ok");
    celebrate(r);
  } else {
    unlocking = false;
    showMsg(r.error, "err");
    if (/username/i.test(r.error)) $("setup").style.display = "block";
  }
});

$("retry").addEventListener("click", () => load().catch((e) => showMsg(String(e.message || e), "err")));

$("saveUser").addEventListener("click", async () => {
  const username = $("username").value.trim();
  if (!username) return;
  showMsg("Checking username…");
  const t = await send({ type: "testUsername", username });
  if (!t.ok) {
    showMsg(t.error, "err");
    return;
  }
  await send({ type: "saveSettings", settings: { username: t.username } });
  $("setup").style.display = "none";
  showMsg(`Saved "${t.username}".`, "ok");
});

// If you solve it on leetcode.com, this tab unlocks on its own. Also keep the
// timer and problem current when they change elsewhere.
chrome.storage.onChanged.addListener(async (changes) => {
  if (changes.challenge && !changes.dailySolvedDate && !$("win").classList.contains("show")) {
    const st = await send({ type: "getStatus" });
    const c = changes.challenge.newValue;
    if (!st.unlocked && c) { renderChallenge(c, st.unlockUntil); renderTimer(st); }
  }
  if (!changes.dailySolvedDate || unlocking || $("win").classList.contains("show")) return;
  const status = await send({ type: "getStatus" });
  if (!status.unlocked) return;
  $("winSmall").textContent = `YouTube unlocked until ${untilText(status.unlockUntil)}`;
  $("win").classList.add("show");
  setTimeout(() => location.replace(returnUrl()), 2500);
});

load().catch((e) => showMsg(String(e.message || e), "err"));
