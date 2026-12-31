let audioCtx = null;
let ringInterval = null;
let heartbeatInterval = null;
let ambienceNode = null;
let activeAudioEl = null;

export function initAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

export function playTone(freq, duration, type = 'sine', gainVal = 0.08, delay = 0) {
  if (!audioCtx) return;
  const now = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playRingtoneBurst() {
  playTone(440, 0.35, 'sine', 0.07, 0);
  playTone(480, 0.35, 'sine', 0.07, 0);
  playTone(440, 0.35, 'sine', 0.07, 0.42);
  playTone(480, 0.35, 'sine', 0.07, 0.42);
  if (navigator.vibrate) navigator.vibrate([220, 120, 220]);
}

export function startRinging() {
  stopRinging();
  playRingtoneBurst();
  ringInterval = setInterval(playRingtoneBurst, 2200);
}

export function stopRinging() {
  if (ringInterval) clearInterval(ringInterval);
  ringInterval = null;
  if (navigator.vibrate) navigator.vibrate(0);
}

export function startAmbience() {
  if (!audioCtx || ambienceNode) return;
  const bufferSize = audioCtx.sampleRate * 2;
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.25;

  const noise = audioCtx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;

  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 340;

  const gain = audioCtx.createGain();
  gain.gain.value = 0.04;

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);
  noise.start();
  ambienceNode = noise;
}

export function stopAmbience() {
  if (ambienceNode) {
    try { ambienceNode.stop(); } catch (_) {}
    ambienceNode = null;
  }
}

export function playSting() {
  playTone(110, 0.7, 'sawtooth', 0.09, 0);
  playTone(116, 0.7, 'sawtooth', 0.08, 0.03);
  if (navigator.vibrate) navigator.vibrate([80, 40, 160]);
}

export function playHeartbeat(speedMs = 750) {
  stopHeartbeat();
  const beat = () => {
    playTone(62, 0.14, 'sine', 0.16, 0);
    playTone(54, 0.16, 'sine', 0.12, 0.18);
    if (navigator.vibrate) navigator.vibrate(35);
  };
  beat();
  heartbeatInterval = setInterval(beat, speedMs);
}

export function stopHeartbeat() {
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  heartbeatInterval = null;
}

export function vibrate(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch (_) {}
}

export function playCallAudio(url, callbacks = {}) {
  stopCallAudio();
  if (!url) {
    if (typeof callbacks.onError === 'function') callbacks.onError();
    return null;
  }
  const el = new Audio(url);
  activeAudioEl = el;
  if (typeof callbacks.onTimeUpdate === 'function') {
    el.addEventListener('timeupdate', () => callbacks.onTimeUpdate(el.currentTime));
  }
  if (typeof callbacks.onEnded === 'function') {
    el.addEventListener('ended', () => callbacks.onEnded());
  }
  if (typeof callbacks.onError === 'function') {
    el.addEventListener('error', () => callbacks.onError());
  }
  el.play().catch(() => {
    if (typeof callbacks.onError === 'function') callbacks.onError();
  });
  return el;
}

export function stopCallAudio() {
  if (activeAudioEl) {
    try { activeAudioEl.pause(); } catch (_) {}
    activeAudioEl = null;
  }
}
