// Synthesized Web Audio API chimes — zero external audio file dependencies
let audioCtx = null;

function ensureContext() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) audioCtx = new AudioCtx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playAlertSound(kind = 'info') {
  try {
    const enabled = localStorage.getItem('tablesync_sound') !== 'off';
    if (!enabled) return;
    const ctx = ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const playTone = (freq, start, duration, type = 'sine', gainVal = 0.14) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(gainVal, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    };

    if (kind === 'ready' || kind === 'success') {
      // Bright hospitality pass chime
      playTone(587.33, now, 0.22, 'triangle', 0.16);
      playTone(880.0, now + 0.14, 0.34, 'triangle', 0.16);
    } else if (kind === 'urgent' || kind === 'delayed') {
      // Distinct double-pulse urgent tone
      playTone(740, now, 0.16, 'sawtooth', 0.09);
      playTone(740, now + 0.22, 0.16, 'sawtooth', 0.09);
      playTone(587, now + 0.44, 0.24, 'triangle', 0.12);
    } else if (kind === 'new_order') {
      // Crisp kitchen ticket bell
      playTone(784, now, 0.18, 'sine', 0.15);
      playTone(1046.5, now + 0.12, 0.32, 'sine', 0.13);
    } else {
      playTone(523.25, now, 0.18, 'sine', 0.1);
    }
  } catch {
    // Browser blocked autoplay until interaction
  }
}

export function isSoundEnabled() {
  return localStorage.getItem('tablesync_sound') !== 'off';
}

export function setSoundEnabled(on) {
  localStorage.setItem('tablesync_sound', on ? 'on' : 'off');
  if (on) playAlertSound('info');
}
