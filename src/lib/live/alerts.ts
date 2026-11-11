/**
 * Optional feedback for the live workout, all feature-detected: a short beep
 * (Web Audio, unlocked by the first tap), vibration (Android; iOS has none)
 * and the screen wake lock (secure context only: HTTPS or localhost, so not
 * over plain LAN http://192.168.x.x).
 */

type AudioCtor = typeof AudioContext;

let ctx: AudioContext | null = null;

const audioCtor = (): AudioCtor | null =>
  typeof window === 'undefined'
    ? null
    : (window.AudioContext ??
      (window as unknown as { webkitAudioContext?: AudioCtor })
        .webkitAudioContext ??
      null);

/** Call from a tap handler: browsers only allow audio after a user gesture. */
export const unlockAudio = () => {
  const Ctor = audioCtor();
  if (!Ctor) {
    return;
  }
  try {
    ctx ??= new Ctor();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    ctx = null;
  }
};

export const beep = (count = 2) => {
  if (!ctx || ctx.state !== 'running') {
    return;
  }
  const start = ctx.currentTime;
  for (let i = 0; i < count; i++) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    const t = start + i * 0.25;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  }
};

export const canVibrate = () =>
  typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

export const vibrate = (pattern: number | number[]) => {
  if (canVibrate()) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // not allowed (no user gesture yet)
    }
  }
};

export const canWakeLock = () =>
  typeof navigator !== 'undefined' &&
  'wakeLock' in navigator &&
  typeof window !== 'undefined' &&
  window.isSecureContext;
