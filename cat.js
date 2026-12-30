// The two cats you picked, with their backgrounds removed.
// up=true: thumbs-up cat (Accepted). up=false: unimpressed cat (anything else).
function leetlockCatSVG(up) {
  const src = chrome.runtime.getURL(up ? "img/cat-up.png" : "img/cat-down.png");
  return `<img src="${src}" alt="">`;
}
