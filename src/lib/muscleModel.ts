export const MUSCLE_MODEL_URL = '/models/muscles-ecorche-v2.glb';
export const MUSCLE_MODEL_CACHE = 'pw-models-v2';

/** Cache the GLB in Cache Storage (HTTPS / localhost). HTTP immutable headers also apply. */
export const precacheMuscleModel = async (): Promise<void> => {
  if (!('caches' in window) || import.meta.env.DEV) {
    return;
  }
  try {
    const cache = await caches.open(MUSCLE_MODEL_CACHE);
    if (!(await cache.match(MUSCLE_MODEL_URL))) {
      await cache.add(MUSCLE_MODEL_URL);
    }
  } catch {
    // private mode / opaque failures are fine — the HTTP cache still helps
  }
};

export const registerModelServiceWorker = (): void => {
  if (!('serviceWorker' in navigator)) {
    return;
  }
  // A cache-first worker in Vite dev will keep a stale GLB after we replace
  // the file on disk — skip it locally and drop any leftover registration.
  if (import.meta.env.DEV) {
    void navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const reg of regs) {
        if (reg.active?.scriptURL.endsWith('/sw-models.js')) {
          void reg.unregister();
        }
      }
    });
    void caches.delete(MUSCLE_MODEL_CACHE);
    void caches.delete('pw-models-v1');

    return;
  }
  void navigator.serviceWorker.register('/sw-models.js').catch(() => {
    // registration is optional
  });
};

export const canUseWebGL = (): boolean => {
  try {
    const canvas = document.createElement('canvas');

    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
};

const mixHex = (a: string, b: string, t: number): string => {
  const parse = (hex: string) => {
    const h = hex.trim().replace('#', '');
    const n =
      h.length === 3
        ? h
            .split('')
            .map((c) => c + c)
            .join('')
        : h;
    const v = Number.parseInt(n.slice(0, 6), 16);

    return [(v >> 16) & 255, (v >> 8) & 255, v & 255] as const;
  };
  try {
    const [ar, ag, ab] = parse(a);
    const [br, bg, bb] = parse(b);
    const ch = (x: number, y: number) => Math.round(x + (y - x) * t);

    return `rgb(${ch(ar, br)}, ${ch(ag, bg)}, ${ch(ab, bb)})`;
  } catch {
    return t > 0.5 ? a : b;
  }
};

/** Ember heatmap: muted at 0, primary at 1. */
export const heatColor = (
  ratio: number,
  primary: string,
  muted: string,
): string => {
  if (ratio <= 0) {
    return muted;
  }
  const steps = [0.2, 0.4, 0.6, 0.8, 1];
  const t = steps.reduce((best, step) => (ratio >= step ? step : best), 0.2);

  return mixHex(muted, primary, t);
};

export const cssColor = (name: string, fallback: string): string => {
  if (typeof window === 'undefined') {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();

  return value || fallback;
};
