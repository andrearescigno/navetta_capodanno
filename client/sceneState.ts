export type SceneState = { carZ: number; titleOpacity: number; hintOpacity: number; fadeOpacity: number; brake: number };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Maps scroll progress through the intro (0..1) to everything the scene animates. */
export function sceneState(progress: number): SceneState {
  const p = clamp(progress, 0, 1);
  return {
    carZ: -(p ** 2.3) * 150,
    titleOpacity: 1 - smooth(0.04, 0.3, p),
    hintOpacity: 1 - smooth(0, 0.08, p),
    fadeOpacity: smooth(0.78, 1, p),
    brake: 1 - 0.35 * smooth(0, 0.08, p),
  };
}
