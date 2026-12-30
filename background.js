// LeetYT background service worker.
// YouTube is blocked until you solve today's LeetCode problem: either the official
// daily, or a random problem at the difficulty you pick. Once solved, YouTube stays
// unlocked until the next LeetCode day starts (00:00 UTC).
// If you open the problem and haven't solved it 30 minutes later, a video opens.

const BLOCK_RULE_ID = 1;
const ALLOW_RULE_ID = 2;
const LEETCODE = "https://leetcode.com";
const RELOCK_ALARM = "relock";
const GIVEUP_ALARM = "giveup";
const GIVEUP_MS = 30 * 60 * 1000;
const DEFAULT_VIDEO = "https://www.youtube.com/watch?v=KeI05l5M0Wk";
const YT_TAB_PATTERNS = ["*://*.youtube.com/*", "*://youtube.com/*", "*://youtu.be/*"];
// Matches youtube.com, any subdomain (www, m, music), and youtu.be short links.
const YT_REGEX = "^https?://([a-z0-9-]+\\.)*(youtube\\.com|youtu\\.be)(/.*)?$";
const YT_HOST_RE = /^([a-z0-9-]+\.)*(youtube\.com|youtu\.be)$/i;

const DEFAULT_SETTINGS = {
  username: "",
  mode: "daily",          // daily | random
  difficulty: "Medium",   // Easy | Medium | Hard (random mode)
  sound: "builtin",       // builtin | custom | off
  showCat: true,
  giveUpVideo: true,
  videoUrl: DEFAULT_VIDEO
};

// ---------- time ----------

// LeetCode's day rolls over at 00:00 UTC (4 PM Pacific standard time).
function utcDate(ms = Date.now()) {
  return new Date(ms).toISOString().slice(0, 10);
}
function prevUtcDate(dateStr) {
  return utcDate(Date.parse(dateStr + "T00:00:00Z") - 86400000);
}
function nextResetMs(ms = Date.now()) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

// ---------- storage ----------

// devApiBase is only used by the automated tests (to point at a mock LeetCode server).
// Nothing in the extension sets it, so normally every request goes to leetcode.com.
async function getState() {
  const s = await chrome.storage.local.get(["settings", "challenge", "dailySolvedDate", "streak", "devApiBase"]);
  return {
    settings: { ...DEFAULT_SETTINGS, ...(s.settings || {}) },
    challenge: s.challenge || null,
    dailySolvedDate: s.dailySolvedDate || "",
    streak: s.streak || { count: 0, lastDate: "" },
    devApiBase: s.devApiBase || ""
  };
}
const setState = (patch) => chrome.storage.local.set(patch);

// ---------- the give-up video ----------

// Returns the YouTube video id from a watch / youtu.be / shorts URL, or null.
function videoIdOf(url) {
  try {
    const u = new URL(url);
    if (!YT_HOST_RE.test(u.hostname)) return null;
    if (/youtu\.be$/i.test(u.hostname)) return u.pathname.slice(1).split("/")[0] || null;
    if (u.pathname === "/watch") return u.searchParams.get("v");
    const m = u.pathname.match(/^\/(shorts|embed|live)\/([^/?#]+)/);
    return m ? m[2] : null;
  } catch (e) {
    return null;
  }
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ---------- blocking ----------

async function isUnlocked() {
  const { dailySolvedDate } = await getState();
  return dailySolvedDate === utcDate();
}

// Runs one at a time, so overlapping calls (startup, alarm, a solve) can't race.
let syncChain = Promise.resolve();
function syncBlocking() {
  syncChain = syncChain.then(doSyncBlocking, doSyncBlocking).catch((e) => console.warn("LeetYT: sync failed", e));
  return syncChain;
}

async function doSyncBlocking() {
  const { settings } = await getState();
  const unlocked = await isUnlocked();
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = [...new Set([BLOCK_RULE_ID, ALLOW_RULE_ID, ...existing.map((r) => r.id)])];

  if (unlocked) {
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds });
    chrome.alarms.create(RELOCK_ALARM, { when: nextResetMs() });
    await chrome.alarms.clear(GIVEUP_ALARM);
    await chrome.action.setBadgeText({ text: "✓" });
    await chrome.action.setBadgeBackgroundColor({ color: "#2cbb5d" });
    return;
  }

  const addRules = [{
    id: BLOCK_RULE_ID,
    priority: 1,
    action: {
      type: "redirect",
      // \0 is the full original URL, so you land back on it after unlocking.
      redirect: { regexSubstitution: chrome.runtime.getURL("blocked.html") + "#\\0" }
    },
    condition: { regexFilter: YT_REGEX, resourceTypes: ["main_frame"] }
  }];
  // The give-up video is the one YouTube page that stays reachable while locked.
  const vid = videoIdOf(settings.videoUrl);
  if (vid) {
    addRules.push({
      id: ALLOW_RULE_ID,
      priority: 2,
      action: { type: "allow" },
      condition: {
        regexFilter: `^https?://(www\\.|m\\.)?youtube\\.com/watch\\?(.*&)?v=${escapeRe(vid)}(&.*)?$`,
        resourceTypes: ["main_frame"]
      }
    });
  }
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules });
  await chrome.alarms.clear(RELOCK_ALARM);
  await chrome.action.setBadgeText({ text: "" });
  await kickOpenYouTubeTabs();
  await scheduleGiveUp();
}

function lockedUrlFor(url) {
  return chrome.runtime.getURL("blocked.html") + "#" + url;
}

async function isAllowedWhileLocked(url) {
  const { settings } = await getState();
  const vid = videoIdOf(settings.videoUrl);
  return !!vid && videoIdOf(url) === vid;
}

// YouTube is a single-page app, so tabs that are already open won't hit the
// redirect rule. Send them to the lock page directly.
async function kickOpenYouTubeTabs() {
  const tabs = await chrome.tabs.query({ url: YT_TAB_PATTERNS });
  for (const tab of tabs) {
    if (!tab.url || (await isAllowedWhileLocked(tab.url))) continue;
    try { await chrome.tabs.update(tab.id, { url: lockedUrlFor(tab.url) }); } catch (e) { /* tab may be gone */ }
  }
}

// Clicking another video inside YouTube doesn't load a new page, so the redirect
// rule never sees it. Catch those in-page navigations here.
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  const url = changeInfo.url;
  if (!url) return;
  let host;
  try { host = new URL(url).hostname; } catch (e) { return; }
  if (!YT_HOST_RE.test(host)) return;
  if ((await isUnlocked()) || (await isAllowedWhileLocked(url))) return;
  try { await chrome.tabs.update(tabId, { url: lockedUrlFor(url) }); } catch (e) { /* tab may be gone */ }
});

// ---------- LeetCode API ----------

// Primary path: fetch straight from the service worker (host permission skips CORS).
// Fallback: run the same fetch inside an open leetcode.com tab, the way the site
// itself calls it.
async function leetcodeQuery(query, variables = {}) {
  const { devApiBase } = await getState();
  const base = devApiBase || LEETCODE;
  const body = JSON.stringify({ query, variables });

  try {
    const res = await fetch(base + "/graphql", {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body
    });
    if (res.ok) {
      const json = await res.json();
      if (json && json.data) return json.data;
    }
  } catch (e) { /* fall through to the tab fallback */ }

  if (devApiBase) throw new Error("Couldn't reach LeetCode.");

  const tabs = await chrome.tabs.query({ url: LEETCODE + "/*" });
  for (const tab of tabs) {
    try {
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        args: [body],
        func: async (b) => {
          const r = await fetch("/graphql", { method: "POST", headers: { "Content-Type": "application/json" }, body: b });
          return r.ok ? r.json() : null;
        }
      });
      if (result && result.result && result.result.data) return result.result.data;
    } catch (e) { /* try the next tab */ }
  }
  throw new Error("Couldn't reach LeetCode. Open leetcode.com in a tab and try again.");
}

async function fetchDailyChallenge() {
  const data = await leetcodeQuery(
    `query { activeDailyCodingChallengeQuestion { date question { titleSlug title difficulty } } }`
  );
  const d = data.activeDailyCodingChallengeQuestion;
  if (!d || !d.question) throw new Error("LeetCode didn't return a daily problem. Try again in a minute.");
  return {
    mode: "daily",
    slug: d.question.titleSlug,
    title: d.question.title,
    difficulty: d.question.difficulty,
    date: d.date,
    issuedAt: Date.now(),
    // Anything accepted since this daily went live counts.
    windowStart: Date.parse(d.date + "T00:00:00Z")
  };
}

const LIST_QUERY = `query l($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
  questionList(categorySlug: $categorySlug, limit: $limit, skip: $skip, filters: $filters) {
    totalNum data { titleSlug title difficulty isPaidOnly } } }`;

// Picks a random free algorithm problem of the given difficulty from LeetCode's full list.
async function fetchRandomChallenge(difficulty) {
  const filters = { difficulty: difficulty.toUpperCase() };
  const head = await leetcodeQuery(LIST_QUERY, { categorySlug: "algorithms", limit: 1, skip: 0, filters });
  const total = head.questionList ? head.questionList.totalNum : 0;
  if (!total) throw new Error("Couldn't get LeetCode's problem list. Try again in a minute.");

  for (let attempt = 0; attempt < 3; attempt++) {
    const pageSize = 50;
    const skip = Math.floor(Math.random() * Math.max(1, total - pageSize + 1));
    const page = await leetcodeQuery(LIST_QUERY, { categorySlug: "algorithms", limit: pageSize, skip, filters });
    const free = ((page.questionList && page.questionList.data) || []).filter((q) => !q.isPaidOnly);
    if (free.length) {
      const q = free[Math.floor(Math.random() * free.length)];
      const now = Date.now();
      return {
        mode: "random",
        slug: q.titleSlug,
        title: q.title,
        difficulty: q.difficulty,
        date: utcDate(now),
        issuedAt: now,
        // Has to be solved after it was handed to you (1-minute grace for clock skew).
        windowStart: now - 60000
      };
    }
  }
  throw new Error("Couldn't find a free problem. Try again in a minute.");
}

function challengeMatches(c, settings) {
  if (!c || c.date !== utcDate()) return false;
  if (c.mode !== settings.mode) return false;
  if (settings.mode === "random" && c.difficulty !== settings.difficulty) return false;
  return true;
}

async function getChallenge() {
  const state = await getState();
  if (challengeMatches(state.challenge, state.settings)) return state.challenge;

  const challenge = state.settings.mode === "random"
    ? await fetchRandomChallenge(state.settings.difficulty)
    : await fetchDailyChallenge();
  await setState({ challenge });
  await chrome.alarms.clear(GIVEUP_ALARM);
  return challenge;
}

// recentAcSubmissionList returns [] for users that don't exist, so look the user up first.
// Returns the username with LeetCode's capitalization, or null if there's no such user.
async function lookupUser(username) {
  const data = await leetcodeQuery(
    `query u($username: String!) { matchedUser(username: $username) { username } }`,
    { username }
  );
  return data.matchedUser ? data.matchedUser.username : null;
}

async function fetchRecentAccepted(username) {
  const data = await leetcodeQuery(
    `query r($username: String!, $limit: Int!) { recentAcSubmissionList(username: $username, limit: $limit) { titleSlug timestamp } }`,
    { username, limit: 20 }
  );
  return data.recentAcSubmissionList || [];
}

// ---------- solving ----------

async function verify() {
  const state = await getState();
  const username = state.settings.username.trim();
  if (!username) return { ok: false, error: "Set your LeetCode username first." };

  let c, user, subs;
  try {
    c = await getChallenge();
    if (c.date !== utcDate()) return { ok: false, error: "LeetCode is switching to a new daily problem. Try again in a minute." };
    user = await lookupUser(username);
    if (!user) return { ok: false, error: `LeetCode user "${username}" wasn't found. Check the username in Settings.` };
    subs = await fetchRecentAccepted(user);
  } catch (e) {
    return { ok: false, error: e.message };
  }

  const hit = subs.find((s) => s.titleSlug === c.slug && Number(s.timestamp) * 1000 >= c.windowStart);
  if (!hit) {
    return {
      ok: false,
      error: `No accepted submission for "${c.title}" yet. Make sure you hit Submit (not just Run), it was Accepted, and your recent submissions are public on your profile.`
    };
  }
  return markSolved();
}

async function markSolved() {
  const state = await getState();
  const today = utcDate();
  const streak = { ...state.streak };
  if (streak.lastDate !== today) {
    streak.count = streak.lastDate === prevUtcDate(today) ? streak.count + 1 : 1;
    streak.lastDate = today;
  }
  await setState({ dailySolvedDate: today, streak });
  await syncBlocking();
  return { ok: true, unlockUntil: nextResetMs(), streak: streak.count };
}

// Called by lc-content.js when you hit Submit on leetcode.com and get a result.
// The result comes straight from LeetCode's own response, so no extra API check is needed.
async function onSubmissionResult(slug, accepted) {
  if (!accepted || (await isUnlocked())) return { unlocked: false };
  let c;
  try { c = await getChallenge(); } catch (e) { return { unlocked: false }; }
  if (!slug || slug !== c.slug || c.date !== utcDate()) return { unlocked: false };
  await markSolved();
  playSoundOffscreen();
  return { unlocked: true };
}

// ---------- 30-minute give-up timer ----------

// The clock starts the first time you open today's problem on leetcode.com.
async function onProblemOpened(slug) {
  if (await isUnlocked()) return { started: false };
  let c;
  try { c = await getChallenge(); } catch (e) { return { started: false }; }
  if (!c || c.slug !== slug || c.date !== utcDate()) return { started: false };
  if (!c.startedAt) {
    c.startedAt = Date.now();
    await setState({ challenge: c });
  }
  await scheduleGiveUp();
  return { started: true, startedAt: c.startedAt };
}

async function scheduleGiveUp() {
  const { settings, challenge: c } = await getState();
  if (!settings.giveUpVideo || !c || !c.startedAt || c.videoShown || c.date !== utcDate() || (await isUnlocked())) {
    await chrome.alarms.clear(GIVEUP_ALARM);
    return;
  }
  const when = c.startedAt + GIVEUP_MS;
  if (when <= Date.now()) return fireGiveUp();
  const existing = await chrome.alarms.get(GIVEUP_ALARM);
  if (!existing || Math.abs(existing.scheduledTime - when) > 1000) chrome.alarms.create(GIVEUP_ALARM, { when });
}

async function fireGiveUp() {
  const { settings, challenge: c } = await getState();
  if (!settings.giveUpVideo || !c || !c.startedAt || c.videoShown || c.date !== utcDate()) return;
  if (await isUnlocked()) return;
  if (Date.now() < c.startedAt + GIVEUP_MS - 5000) return scheduleGiveUp();
  c.videoShown = true;
  await setState({ challenge: c });
  await chrome.alarms.clear(GIVEUP_ALARM);
  // While locked, the block rules always include an allow rule for this video.
  await chrome.tabs.create({ url: settings.videoUrl, active: true });
}

// ---------- sound ----------

// Plays the success sound from an offscreen page, which isn't subject to the
// leetcode.com tab's autoplay rules.
async function playSoundOffscreen() {
  const { settings } = await getState();
  if (settings.sound === "off") return null;
  let dataUrl = null;
  if (settings.sound === "custom") {
    const { customSound } = await chrome.storage.local.get("customSound");
    dataUrl = customSound ? customSound.dataUrl : null;
  }
  try {
    const has = await chrome.offscreen.hasDocument();
    if (!has) {
      await chrome.offscreen.createDocument({
        url: "offscreen.html",
        reasons: ["AUDIO_PLAYBACK"],
        justification: "Play the success sound when you solve the problem."
      });
    }
    return await chrome.runtime.sendMessage({ target: "offscreen", type: "play", sound: settings.sound, dataUrl });
  } catch (e) {
    console.warn("LeetYT: offscreen sound failed", e);
    return null;
  }
}

// ---------- status ----------

async function getStatus() {
  const s = await getState();
  const today = utcDate();
  const streakAlive = s.streak.lastDate === today || s.streak.lastDate === prevUtcDate(today);
  const c = s.challenge;
  return {
    unlocked: s.dailySolvedDate === today,
    unlockUntil: nextResetMs(),
    username: s.settings.username,
    settings: s.settings,
    streak: streakAlive ? s.streak.count : 0,
    giveUpAt: c && c.startedAt && !c.videoShown && s.settings.giveUpVideo && c.date === today ? c.startedAt + GIVEUP_MS : null
  };
}

// ---------- events ----------

chrome.runtime.onInstalled.addListener(async (details) => {
  const { settings } = await chrome.storage.local.get("settings");
  const prev = settings || {};
  // Keep known settings across updates; drop anything left over from older versions.
  const next = { ...DEFAULT_SETTINGS };
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (prev[k] !== undefined) next[k] = prev[k];
  await setState({ settings: next });
  await chrome.storage.local.remove(["unlockUntil", "dailyDoneDate", "solvedSlugs"]);
  await syncBlocking();
  if (details.reason === "install") chrome.runtime.openOptionsPage();
});

chrome.runtime.onStartup.addListener(syncBlocking);

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === RELOCK_ALARM) syncBlocking();
  if (alarm.name === GIVEUP_ALARM) fireGiveUp();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.target === "offscreen") return false; // meant for offscreen.js
  const handlers = {
    submissionResult: () => onSubmissionResult(msg.slug, msg.accepted),
    problemOpened: () => onProblemOpened(msg.slug),
    getStatus,
    getChallenge: async () => {
      try { return { ok: true, challenge: await getChallenge() }; }
      catch (e) { return { ok: false, error: e.message }; }
    },
    verify,
    saveSettings: async () => {
      const { settings } = await getState();
      const next = { ...settings, ...msg.settings };
      await setState({ settings: next });
      // Video link or timer setting may have changed: refresh the allow rule and timer.
      await syncBlocking();
      return { ok: true };
    },
    testUsername: async () => {
      try {
        const user = await lookupUser(msg.username);
        if (!user) return { ok: false, error: `LeetCode user "${msg.username}" wasn't found.` };
        const subs = await fetchRecentAccepted(user);
        return { ok: true, username: user, count: subs.length };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    }
  };
  const h = handlers[msg.type];
  if (!h) return false;
  h().then(sendResponse, (e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
  return true; // keep the channel open for the async response
});
