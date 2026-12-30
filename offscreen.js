// Plays the success sound on request from the background worker.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.target !== "offscreen" || msg.type !== "play") return false;
  playSuccessSound(msg.sound, msg.dataUrl).then((ms) => {
    sendResponse({ played: ms > 0, ms });
    // Close this page once the sound has finished.
    setTimeout(() => window.close(), Math.max(ms, 500) + 1500);
  });
  return true;
});
