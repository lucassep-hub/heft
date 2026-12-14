// Haptics and sound. iOS Safari ignores navigator.vibrate, so a short chime is the
// fallback; the AudioContext must be unlocked by a user gesture first.
let ctx: AudioContext | null = null;

export const unlockAudio = () => {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* ignore */
  }
};

const tone = (freq: number, start: number, dur: number, gain = 0.18) => {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, ctx.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, ctx.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + start);
  o.stop(ctx.currentTime + start + dur + 0.05);
};

export const buzz = (pattern: number | number[]) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* ignore */
  }
};

export const restDoneAlert = () => {
  buzz([200, 100, 200]);
  tone(880, 0, 0.25);
  tone(1320, 0.28, 0.35);
};

export const setLoggedTick = () => buzz(15);
