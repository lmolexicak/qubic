import { getSettings } from './storage.js';

let audioCtx = null;

function getContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, duration, type = 'sine', volume = 0.08, delay = 0) {
  if (!getSettings().sound) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playMoveSound(player) {
  const baseFreq = player === 'X' ? 520 : 410;
  playTone(baseFreq, 0.09, 'triangle', 0.09, 0);
}

export function playWinSound() {
  playTone(523.25, 0.14, 'triangle', 0.1, 0);
  playTone(659.25, 0.14, 'triangle', 0.1, 0.1);
  playTone(783.99, 0.24, 'triangle', 0.11, 0.2);
}

export function playDrawSound() {
  playTone(440, 0.14, 'sine', 0.07, 0);
  playTone(392, 0.18, 'sine', 0.07, 0.13);
}

export function playUndoSound() {
  playTone(360, 0.08, 'sine', 0.06, 0);
}
