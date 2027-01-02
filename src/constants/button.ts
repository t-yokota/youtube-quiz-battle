/** この距離（px）を超えて動いたら、3Dボタンの操作を早押しではなく回転として扱う */
export const DRAG_THRESHOLD_PX = 8
export type ButtonMode = '2d' | '3d'
export type ButtonModelId = 'simple-round-v1' | 'waseda-style-v1'
export const BUTTON_MODE_OPTIONS: readonly { value: ButtonMode; label: string }[] = [
  { value: '2d', label: '2D' },
  { value: '3d', label: '3D' },
]
// 括弧は半角。全角の閉じ括弧は字幅の右半分が空白になり、右の余白が広く見えるため
export const BUTTON_MODEL_OPTIONS: readonly { value: ButtonModelId; label: string }[] = [
  { value: 'simple-round-v1', label: '丸型' },
  { value: 'waseda-style-v1', label: '箱型 (大ランプ)' },
]
export interface ButtonSettings {
  schemaVersion: 1
  renderMode: ButtonMode
  modelId: ButtonModelId
  appearancePresetId: 'original-v1'
}
export const defaultButton: Readonly<ButtonSettings> = Object.freeze({
  schemaVersion: 1,
  renderMode: '3d',
  modelId: 'simple-round-v1',
  appearancePresetId: 'original-v1',
})
export function isButtonModel(value: unknown): value is ButtonModelId {
  return value === 'simple-round-v1' || value === 'waseda-style-v1'
}
export function readButtonSettings(value: unknown): ButtonSettings {
  if (value && typeof value === 'object') {
    const saved = value as Partial<ButtonSettings>
    if (
      saved.schemaVersion === 1 &&
      isButtonModel(saved.modelId) &&
      (saved.renderMode === '2d' || saved.renderMode === '3d') &&
      saved.appearancePresetId === 'original-v1'
    ) {
      return { ...defaultButton, renderMode: saved.renderMode, modelId: saved.modelId }
    }
  }
  return { ...defaultButton }
}
