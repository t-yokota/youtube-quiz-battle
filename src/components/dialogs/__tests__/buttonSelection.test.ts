import { createApp, h, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import SettingsGeneral from '../SettingsGeneral.vue'
import { useGameStore } from '@/stores/gameStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { GameState } from '@/types'
let cleanup: () => void
beforeEach(() => localStorage.clear())
afterEach(() => cleanup?.())
it('表示方式→3Dタイプの階層を表示し、プレイ中も表示設定を変更できる', async () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const game = useGameStore(),
    settings = useSettingsStore()
  game.transitionToState(GameState.READY)
  const host = document.createElement('div')
  const app = createApp(() => h(SettingsGeneral, { volumeLevel: 2 })).use(pinia)
  app.mount(host)
  cleanup = () => app.unmount()
  const choose = async (id: string, label: string) => {
    host.querySelector<HTMLButtonElement>(`#${id}`)!.click()
    await nextTick()
    const options = [...host.querySelectorAll<HTMLElement>(`#${id}-list [role="option"]`)]
    options.find((option) => option.textContent?.trim() === label)!.click()
    await nextTick()
  }
  const shown = (id: string) => host.querySelector(`#${id}`)?.textContent?.trim()
  const mode = host.querySelector<HTMLButtonElement>('#button-mode')!
  expect(mode.closest('.setting-row')!.querySelector('.seek-description')!.textContent).toBe(
    '早押しボタンの見た目',
  )
  expect(shown('button-mode')).toBe('3D')
  expect(shown('button-model')).toBe('丸型')
  await choose('button-mode', '2D')
  expect(host.querySelector('#button-model')).toBeNull()
  await choose('button-mode', '3D')
  host.querySelector<HTMLButtonElement>('#button-model')!.click()
  await nextTick()
  expect(
    [...host.querySelectorAll('#button-model-list [role="option"]')].map((option) => [
      option.textContent?.trim(),
      option.getAttribute('aria-selected'),
    ]),
  ).toEqual([
    ['丸型', 'true'],
    ['箱型 (大ランプ)', 'false'],
  ])
  host.querySelector<HTMLButtonElement>('#button-model')!.click()
  await nextTick()
  expect(host.querySelector('#button-model-list')).toBeNull()
  expect(mode.closest('.setting-row')!.querySelector('.seek-description')!.textContent).toBe(
    '早押しボタンの見た目',
  )
  await choose('button-model', '箱型 (大ランプ)')
  expect(settings.button.modelId).toBe('waseda-style-v1')
  await choose('button-mode', '2D')
  expect(host.querySelector('#button-model')).toBeNull()
  await choose('button-mode', '3D')
  expect(shown('button-model')).toBe('箱型 (大ランプ)')
  game.transitionToState(GameState.QUESTIONING)
  await nextTick()
  expect(mode.disabled).toBe(false)
  await choose('button-model', '丸型')
  expect(settings.button.modelId).toBe('simple-round-v1')
  await choose('button-mode', '2D')
  expect(settings.button.renderMode).toBe('2d')
  game.transitionToState(GameState.FINISHED)
  await nextTick()
  expect(mode.disabled).toBe(false)
})
