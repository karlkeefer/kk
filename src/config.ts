// Tunable constants for the moon background.

export type Vec2 = [number, number];

/** The background photo, served from public/. */
export const IMAGE_SRC = `${import.meta.env.BASE_URL}img/moon.jpg`;
export const IMAGE_SIZE = { width: 1920, height: 1280 } as const;

/** Moon centre in image uv (y up). */
export const MOON_CENTER: Vec2 = [0.824, 0.379];
/** Moon radius, in image heights. */
export const MOON_RADIUS = 131 / IMAGE_SIZE.height;

/** Render-buffer cap: keeps 4K/5K screens cheap. */
export const MAX_PIXELS = 2.0e6;
export const MAX_DPR = 1.5;

// Overall effect strength (0..1). Every effect scales linearly with these.
/** A link hovered / pressed / focused. */
export const HOVER_STRENGTH = 0.3;
/** The idle cycle on touch devices. */
export const AMBIENT_STRENGTH = 0.1;

/** Seconds each link's effect gets in the touch-device ambient cycle. */
export const AMBIENT_SLOT_SECONDS = 6;

/** How long a touch-triggered effect lingers after the finger lifts, in ms. */
export const TOUCH_LINGER_MS = 1200;

/** Keef Le Beef's tempo: 108 bpm. The shader's kick pulse uses the same rate. */
export const BEAT_HZ = 1.8;
