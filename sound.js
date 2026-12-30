// Success sound: an original brass-style fanfare made with the Web Audio API,
// or a sound file you choose in Settings.

function playFanfare() {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0.5;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);

  // One brassy note: two detuned saws through a lowpass that opens on the attack.
  function brass(freq, start, dur, vol = 0.22) {
    const t0 = ctx.currentTime + start;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 2;
    filter.frequency.setValueAtTime(freq * 1.5, t0);
    filter.frequency.linearRampToValueAtTime(freq * 6, t0 + 0.06);
    filter.frequency.exponentialRampToValueAtTime(freq * 2.5, t0 + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(vol, t0 + 0.03);
    env.gain.setValueAtTime(vol, t0 + Math.max(0.04, dur - 0.12));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    for (const detune of [-7, 7]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = freq;
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    }
    filter.connect(env).connect(master);
  }

  // Low drum-like hit under the final chord.
  function boom(start) {
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(140, t0);
    osc.frequency.exponentialRampToValueAtTime(45, t0 + 0.5);
    g.gain.setValueAtTime(0.9, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + 0.75);
  }

  const N = { G3: 196, C4: 261.63, E4: 329.63, G4: 392, A4: 440, Bb4: 466.16, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, C6: 1046.5 };

  // Pickup run, a held step, then a big resolving chord.
  brass(N.G4, 0.00, 0.14);
  brass(N.C5, 0.15, 0.14);
  brass(N.E5, 0.30, 0.14);
  brass(N.G5, 0.45, 0.42, 0.26);
  brass(N.Bb4, 0.45, 0.42, 0.14);
  brass(N.D5, 0.45, 0.42, 0.14);

  brass(N.F5, 0.92, 0.16, 0.2);
  brass(N.A4, 0.92, 0.16, 0.12);

  boom(1.12);
  brass(N.C6, 1.12, 1.6, 0.24);
  brass(N.G5, 1.12, 1.6, 0.16);
  brass(N.E5, 1.12, 1.6, 0.16);
  brass(N.C5, 1.12, 1.6, 0.14);
  brass(N.C4, 1.12, 1.6, 0.16);
  brass(N.G3, 1.12, 1.6, 0.12);

  setTimeout(() => ctx.close(), 3200);
  return 2800; // roughly how long it rings, in ms
}

// Plays whatever the settings say. Returns about how long to wait before navigating away.
// dataUrl is passed in by the offscreen page, which can't read chrome.storage itself.
async function playSuccessSound(soundSetting, dataUrl) {
  try {
    if (soundSetting === "off") return 0;
    if (soundSetting === "custom") {
      if (!dataUrl && chrome.storage) {
        const { customSound } = await chrome.storage.local.get("customSound");
        dataUrl = customSound && customSound.dataUrl;
      }
      if (dataUrl) {
        const audio = new Audio(dataUrl);
        await audio.play();
        await new Promise((r) => (audio.readyState >= 1 ? r() : audio.addEventListener("loadedmetadata", r, { once: true })));
        const ms = Number.isFinite(audio.duration) ? audio.duration * 1000 : 3000;
        return Math.min(ms, 8000);
      }
    }
    return playFanfare();
  } catch (e) {
    console.warn("LeetYT: couldn't play sound", e);
    return 0;
  }
}
