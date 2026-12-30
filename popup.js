const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);

function untilText(ms) {
  const d = new Date(ms);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return time + (d.toDateString() === new Date().toDateString() ? " today" : " tomorrow");
}

async function render() {
  const st = await send({ type: "getStatus" });
  if (st.unlocked) {
    $("state").textContent = "Solved for today ✓";
    $("state").className = "state open";
    $("detail").textContent = `YouTube unlocked until ${untilText(st.unlockUntil)}`;
  } else {
    $("state").textContent = "YouTube locked";
    $("state").className = "state locked";
    $("detail").textContent = st.username ? "Solve today's problem to unlock it." : "Set your LeetCode username in Settings.";
  }
  $("streak").textContent = st.streak ? `🔥 ${st.streak}-day streak` : "";
}

$("settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
render();
