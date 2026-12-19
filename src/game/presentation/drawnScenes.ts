export interface SceneState {
  sys: { isActive(): boolean; isPaused(): boolean };
}

export const isDrawn = (scene: SceneState): boolean => scene.sys.isActive() || scene.sys.isPaused();
