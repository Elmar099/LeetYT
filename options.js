const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);
const MAX_SOUND_BYTES = 5 * 1024 * 1024;

function showMsg(text, kind) {
  $("msg").textContent = text;
  $("msg").className = "msg " + (kind || "");
}

const soundChoice = () => document.querySelector('input[name="sound"]:checked').value;
const modeChoice = () => document.querySelector('input[name="mode"]:checked').value;

// Accepts youtube.com/watch?v=…, youtu.be/…, and /shorts/… links.
function isYouTubeVideo(url) {
  try {
    const u = new URL(url);
    if (!/^([a-z0-9-]+\.)*(youtube\.com|youtu\.be)$/i.test(u.hostname)) return false;
    if (/youtu\.be$/i.test(u.hostname)) return u.pathname.length > 1;
    return (u.pathname === "/watch" && !!u.searchParams.get("v")) || /^\/(shorts|live)\/[^/]+/.test(u.pathname);
  } catch (e) {
    return false;
  }
}

// Turns youtu.be and /shorts/ links into a normal watch link (the only form allowed through while locked).
function canonicalVideoUrl(url) {
  const u = new URL(url);
  let id = null;
  if (/youtu\.be$/i.test(u.hostname)) id = u.pathname.slice(1).split("/")[0];
  else if (u.pathname === "/watch") id = u.searchParams.get("v");
  else id = u.pathname.split("/")[2];
  return "https://www.youtube.com/watch?v=" + id;
}

async function load() {
  const { settings } = await send({ type: "getStatus" });
  $("username").value = settings.username;
  const radio = document.querySelector(`input[name="sound"][value="${settings.sound}"]`) || document.querySelector('input[value="builtin"]');
  radio.checked = true;
  $("showCat").checked = settings.showCat !== false;
  (document.querySelector(`input[name="mode"][value="${settings.mode}"]`) || document.querySelector('input[name="mode"][value="daily"]')).checked = true;
  $("difficulty").value = settings.difficulty;
  $("giveUpVideo").checked = settings.giveUpVideo !== false;
  $("videoUrl").value = settings.videoUrl;
  const { customSound } = await chrome.storage.local.get("customSound");
  $("fileName").textContent = customSound ? customSound.name : "No file chosen";

  $("resetLocal").textContent = new Date(new Date().setUTCHours(0, 0, 0, 0)).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

$("test").addEventListener("click", async () => {
  const username = $("username").value.trim();
  if (!username) return showMsg("Enter a username first.", "err");
  showMsg("Checking…");
  const r = await send({ type: "testUsername", username });
  if (r.ok) {
    $("username").value = r.username;
    showMsg(`Found "${r.username}" (${r.count} recent accepted submission${r.count === 1 ? "" : "s"}).`, "ok");
  }
  else showMsg(r.error, "err");
});

$("pick").addEventListener("click", () => $("file").click());

$("file").addEventListener("change", () => {
  const f = $("file").files[0];
  if (!f) return;
  if (f.size > MAX_SOUND_BYTES) return showMsg("That file is over 5 MB. Pick a shorter clip.", "err");
  const reader = new FileReader();
  reader.onload = async () => {
    await chrome.storage.local.set({ customSound: { name: f.name, dataUrl: reader.result } });
    $("fileName").textContent = f.name;
    document.querySelector('input[value="custom"]').checked = true;
    await send({ type: "saveSettings", settings: { sound: "custom" } });
    showMsg(`Using "${f.name}".`, "ok");
  };
  reader.readAsDataURL(f);
});

$("preview").addEventListener("click", async () => {
  const choice = soundChoice();
  if (choice === "custom") {
    const { customSound } = await chrome.storage.local.get("customSound");
    if (!customSound) return showMsg("Choose a sound file first.", "err");
  }
  if (choice === "off") return showMsg("Sound is off.");
  playSuccessSound(choice);
});

$("save").addEventListener("click", async () => {
  const sound = soundChoice();
  if (sound === "custom") {
    const { customSound } = await chrome.storage.local.get("customSound");
    if (!customSound) return showMsg("Choose a sound file first, or pick another option.", "err");
  }
  const giveUpVideo = $("giveUpVideo").checked;
  let videoUrl = $("videoUrl").value.trim();
  if (giveUpVideo || videoUrl) {
    if (!isYouTubeVideo(videoUrl)) return showMsg("The video link needs to be a YouTube video link.", "err");
    videoUrl = canonicalVideoUrl(videoUrl);
  }

  let username = $("username").value.trim();
  if (username) {
    showMsg("Checking username…");
    const t = await send({ type: "testUsername", username });
    if (!t.ok) return showMsg(t.error, "err");
    username = t.username;
  }
  await send({ type: "saveSettings", settings: {
    username, sound, showCat: $("showCat").checked,
    mode: modeChoice(), difficulty: $("difficulty").value,
    giveUpVideo, ...(videoUrl ? { videoUrl } : {})
  } });
  await load();
  showMsg("Saved.", "ok");
});

load();
