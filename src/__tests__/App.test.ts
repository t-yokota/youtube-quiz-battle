import {
  ANSWER_START_DELAY_MS,
  STARTUP_GRACE_MS,
  TIME_UPDATE_INTERVAL_MS,
} from '@/constants/timing'
import { createApp, nextTick, ref } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../App.vue'
import { useGameStore } from '@/stores/gameStore'
import { GameState, ButtonState } from '@/types'
import { createAnalyticsService } from '@/services/analyticsService'
import { useSettingsStore } from '@/stores/settingsStore'
import { PROGRESS_SAVE_INTERVAL_MS } from '@/constants/progress'
import { loadProgress, saveProgress } from '@/services/progressStorage'
import { useDebugStore } from '@/stores/debugStore'
import { fakePlayer, quizFixture } from './helpers/gameFixture'
import { createYouTubePlayerManager } from '@/services/youtubePlayer'

vi.mock('@/services/quizDataLoader', async () => {
  const { quizFixture } = await import('./helpers/gameFixture')
  return {
    extractQuizIdFromUrl: () => 'sample',
    loadQuizData: async () => quizFixture({ debug: true }),
  }
})
vi.mock('@/services/youtubePlayer', async () => {
  const { fakePlayer } = await import('./helpers/gameFixture')
  return {
    loadYouTubeIframeAPI: async () => {},
    createYouTubePlayerManager: vi.fn(async () => fakePlayer().player),
  }
})
vi.mock('@/services/audioManager', () => ({
  createAudioManager: () => ({
    init: () =>
      new Promise<void>((_resolve, reject) => {
        rejectAudioInit = reject
      }),
    setVolume: vi.fn(),
    setSoundEnabled: vi.fn(),
    unlock: vi.fn(),
    playSound: vi.fn(),
    stopSound: vi.fn(),
    dispose: vi.fn(),
  }),
}))
vi.mock('virtual:pwa-register/vue', () => ({
  useRegisterSW: () => ({ needRefresh, updateServiceWorker }),
}))
vi.mock('@/services/analyticsService', () => ({
  createAnalyticsService: vi.fn(() => ({
    init: async () => {},
    setDebugMode: vi.fn(),
    logQuizSessionStarted: vi.fn(),
    logQuizSessionCompleted: vi.fn(),
    logSettingChanged: vi.fn(),
    logQuestionAnswered: vi.fn(),
    logAnswerSubmitted: vi.fn(),
  })),
}))
const needRefresh = ref(false)
const updateServiceWorker = vi.fn(async () => {})
let rejectAudioInit: (error: Error) => void
const buttonView = vi.hoisted(() => ({
  setState: vi.fn(),
  setInteractionEnabled: vi.fn(),
  setFitInitialRotation: vi.fn(),
  captureLayoutRotation: vi.fn(),
  setModel: vi.fn(),
  playStartPress: vi.fn(),
  dispose: vi.fn(),
}))
vi.mock('@/components/game/button3d/view', () => ({ createButtonView: () => buttonView }))
let errorListener: ((error: Error) => void) | undefined
let isMounted = false
let app: ReturnType<typeof createApp>
let host: HTMLElement
let store: ReturnType<typeof useGameStore>
async function flush() {
  for (let i = 0; i < 8; i++) await nextTick()
}
beforeEach(async () => {
  vi.useFakeTimers()
  localStorage.clear()
  needRefresh.value = false
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  )
  errorListener = undefined
  vi.mocked(createYouTubePlayerManager).mockImplementation(async () => {
    const player = fakePlayer().player
    player.onError = (callback) => {
      errorListener = callback
    }
    return player
  })
  const pinia = createPinia()
  host = document.createElement('div')
  document.body.append(host)
  app = createApp(App)
  app.use(pinia)
  app.mount(host)
  isMounted = true
  store = useGameStore(pinia)
  await flush()
  expect(store.currentState).toBe(GameState.READY)
})
afterEach(() => {
  if (isMounted) app.unmount()
  isMounted = false
  host.remove()
  // 閉じるアニメーション中に残った窓を、次のテストへ持ち越さない
  document
    .querySelectorAll('.start-dialog, .pwa-update-layer')
    .forEach((element) => element.remove())
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
function startButton() {
  return document.querySelector<HTMLButtonElement>('.start-dialog .primary-button')!
}
function space() {
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }),
  )
}
it.each(['.check-toggle', '.display-mode-toggle', '.button-type-toggle'])(
  '%sの操作後はフォーカスを外し、Spaceを早押しに使える',
  async (selector) => {
    startButton().click()
    if (selector === '.button-type-toggle') useSettingsStore().setButtonMode('3d')
    await flush()
    await vi.dynamicImportSettled()
    const control = host.querySelector<HTMLButtonElement>(selector)!
    control.focus()
    control.click()
    await flush()
    expect(document.activeElement).not.toBe(control)
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }),
    )
    await flush()
    expect(store.currentState).toBe(GameState.TALKING)
  },
)
it('解答入力欄のクリックでは入力フォーカスを維持する', async () => {
  startButton().click()
  store.transitionToState(GameState.ANSWERING)
  await flush()
  const input = host.querySelector<HTMLInputElement>('.answer-input')!
  input.focus()
  input.click()
  await flush()
  expect(document.activeElement).toBe(input)
})
it('設定を閉じると設定ボタンではなく早押し操作へフォーカスを戻す', async () => {
  startButton().click()
  await flush()
  const settings = host.querySelector<HTMLButtonElement>('[aria-label="設定を開く"]')!
  settings.focus()
  settings.click()
  await flush()
  document.querySelector<HTMLButtonElement>('[aria-label="設定を閉じる"]')!.click()
  await flush()
  expect(document.activeElement).toBe(host.querySelector('.button-hit'))
})
it('動画非表示の解答中はプレイヤーを保持して解答中表示に置き換える', async () => {
  const player = host.querySelector('#youtube-player-element')
  useDebugStore().setHideVideoPlayerDuringAnswerOverride(true)
  store.transitionToState(GameState.ANSWERING)
  await flush()
  expect(host.querySelector('.answering-placeholder')?.textContent).toContain('解答中')
  expect(host.querySelectorAll('.answering-dot')).toHaveLength(3)
  expect(host.querySelector('#youtube-player-element')).toBe(player)
  store.transitionToState(GameState.QUESTIONING)
  await flush()
  expect(host.querySelector('.answering-placeholder')).toBeNull()
  expect(host.querySelector('#youtube-player-element')).toBe(player)
})
it('3DのチェックOFFではSpaceでも押下演出を開始してからゲームを開始する', async () => {
  useSettingsStore().setButtonMode('3d')
  useSettingsStore().setButtonCheckEnabled(false)
  await flush()
  await vi.dynamicImportSettled()
  startButton().click()
  await flush()
  buttonView.playStartPress.mockClear()
  buttonView.playStartPress.mockImplementationOnce(() => {
    expect(store.currentState).toBe(GameState.READY)
    expect(store.buttonState).toBe(ButtonState.STANDBY)
  })
  space()
  await flush()
  expect(buttonView.playStartPress).toHaveBeenCalledOnce()
  expect(store.currentState).toBe(GameState.TALKING)
  expect(store.buttonState).toBe(ButtonState.DISABLED)
  space()
  expect(buttonView.playStartPress).toHaveBeenCalledOnce()
})
it('ゲート表示中のSpaceでゲームを開始せず、ゲート後は開始できる', async () => {
  space()
  await flush()
  expect(store.currentState).toBe(GameState.READY)
  startButton().click()
  await flush()
  space()
  await flush()
  expect(store.currentState).toBe(GameState.TALKING)
})
it('設定表示中の背面へのSpaceで解答権を取得しない', async () => {
  startButton().click()
  await flush()
  host.querySelector<HTMLButtonElement>('[aria-label="設定を開く"]')!.click()
  await flush()
  store.setCurrentQuestionIndex(0)
  store.transitionToState(GameState.QUESTIONING)
  space()
  await flush()
  expect(store.buttonState).toBe(ButtonState.STANDBY)
  expect(store.currentState).toBe(GameState.QUESTIONING)
})

it('ready後のPlayerエラーを表示し、ゲームループと解答タイマーを停止する', async () => {
  const player = await vi.mocked(createYouTubePlayerManager).mock.results.at(-1)!.value
  startButton().click()
  await flush()
  store.setCurrentQuestionIndex(0)
  store.transitionToState(GameState.QUESTIONING)
  space()
  vi.advanceTimersByTime(ANSWER_START_DELAY_MS)
  expect(store.currentState).toBe(GameState.ANSWERING)
  // フェイクが保持する実行時エラー通知を発火する
  errorListener?.(new Error('YouTube Player Error: 150'))
  await flush()
  expect(document.body.textContent).toContain('動画')
  expect(document.body.textContent).toContain('再読み込み')
  const remaining = store.answerTimeRemaining
  await vi.advanceTimersByTimeAsync(20000)
  expect(store.answerTimeRemaining).toBe(remaining)
  expect(vi.getTimerCount()).toBe(0)
  expect(player.pauseVideo).toHaveBeenCalled()
})

it('遅れて失敗する音声初期化でも稼働中のゲームを停止する', async () => {
  const player = await vi.mocked(createYouTubePlayerManager).mock.results.at(-1)!.value
  startButton().click()
  await flush()
  space()
  await flush()
  rejectAudioInit(new Error('AUDIO_LOAD_FAILED'))
  await flush()
  expect(player.pauseVideo).toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(20000)
  expect(vi.getTimerCount()).toBe(0)
  expect(document.body.textContent).toContain('再読み込み')
})

function analytics() {
  return vi.mocked(createAnalyticsService).mock.results.at(-1)!.value as ReturnType<
    typeof createAnalyticsService
  >
}
async function startQuiz() {
  startButton().click()
  await flush()
  space()
  await flush()
}
it('開始時の実効設定を一度送信し、進行中の設定変更だけを通知する', async () => {
  const service = analytics()
  const settings = useSettingsStore()
  const debug = useDebugStore()
  settings.setDisableSeekbarOverride(false)
  debug.setAnswerTimeLimitOverride(20)
  debug.setMaxAttemptsOverride(2)
  debug.setJumpToRevealPeriodOverride(true)
  debug.setHideVideoPlayerDuringAnswerOverride(true)
  await flush()
  expect(service.logSettingChanged).not.toHaveBeenCalled()
  await startQuiz()
  expect(service.logQuizSessionStarted).toHaveBeenCalledExactlyOnceWith({
    quizSessionId: expect.any(String),
    quizId: 'sample',
    videoId: quizFixture().videoId,
    videoTitle: 'Quiz',
    totalQuestions: 3,
    buttonCheckEnabled: false,
    seekAllowed: true,
    jumpToRevealPeriod: true,
    hideVideoPlayerDuringAnswer: true,
    answerTimeLimit: 20,
    maxAttempts: 2,
  })
  settings.setDisableSeekbarOverride(true)
  settings.setButtonCheckEnabled(true)
  debug.setAnswerTimeLimitOverride(15)
  debug.setMaxAttemptsOverride(3)
  debug.setJumpToRevealPeriodOverride(false)
  debug.setHideVideoPlayerDuringAnswerOverride(false)
  await flush()
  const calls = vi
    .mocked(service.logSettingChanged)
    .mock.calls.map(([event]) => [event.settingName, event.settingValue])
  expect(calls).toEqual(
    expect.arrayContaining([
      ['seek_allowed', false],
      ['button_check_enabled', true],
      ['answer_time_limit', 15],
      ['max_attempts', 3],
      ['jump_to_reveal_period', false],
      ['hide_video_player_during_answer', false],
    ]),
  )
  expect(calls).toHaveLength(6)
})
it('複数試行・スキップ・無解答のpayloadと完走集計を一度だけ送信する', async () => {
  const service = analytics()
  await startQuiz()
  const session = vi.mocked(service.logQuizSessionStarted).mock.calls[0][0].quizSessionId
  store.setCurrentQuestionIndex(0)
  store.initializeForQuestion()
  store.transitionToState(GameState.ANSWERING)
  store.recordButtonPress(1.2)
  store.handleAnswerSubmit('不正解')
  await flush()
  expect(service.logAnswerSubmitted).not.toHaveBeenCalled()
  store.recordButtonPress(2.5)
  store.handleAnswerSubmit('東京')
  await flush()
  const common = {
    quizSessionId: session,
    quizId: 'sample',
    videoId: quizFixture().videoId,
    videoTitle: 'Quiz',
    questionIndex: 0,
    questionText: undefined,
  }
  expect(vi.mocked(service.logAnswerSubmitted).mock.calls.map(([event]) => event)).toEqual([
    {
      ...common,
      attemptIndex: 1,
      answer: '不正解',
      isCorrect: false,
      isFinalAttempt: false,
      submissionType: 'manual',
      timeUntilPressSec: 1.2,
    },
    {
      ...common,
      attemptIndex: 2,
      answer: '東京',
      isCorrect: true,
      isFinalAttempt: true,
      submissionType: 'manual',
      timeUntilPressSec: 2.5,
    },
  ])
  expect(service.logQuestionAnswered).toHaveBeenCalledExactlyOnceWith({
    ...common,
    result: 'correct',
    attemptsUsed: 2,
    answers: '不正解|東京',
    timesUntilPressSec: '1.2|2.5',
    firstTimeUntilPressSec: 1.2,
  })
  const noAttempts = { timesUntilPress: [], submissionTypes: [] }
  store.recordResult(2, false, '大阪', [], true, noAttempts)
  store.recordResult(3, false, '京都', [], false, noAttempts)
  store.transitionToState(GameState.FINISHED)
  await flush()
  expect(vi.mocked(service.logQuestionAnswered).mock.calls.map(([event]) => event.result)).toEqual([
    'correct',
    'skipped',
    'unanswered',
  ])
  expect(service.logQuizSessionCompleted).toHaveBeenCalledExactlyOnceWith({
    quizSessionId: session,
    quizId: 'sample',
    videoId: quizFixture().videoId,
    videoTitle: 'Quiz',
    totalQuestions: 3,
    correctCount: 1,
    incorrectCount: 0,
    skippedCount: 1,
    unansweredCount: 1,
    totalAttempts: 2,
  })
  store.transitionToState(GameState.FINISHED)
  store.recordResult(3, false, '京都', [], false, noAttempts)
  await flush()
  expect(service.logQuestionAnswered).toHaveBeenCalledTimes(3)
  expect(service.logAnswerSubmitted).toHaveBeenCalledTimes(2)
  expect(service.logQuizSessionCompleted).toHaveBeenCalledTimes(1)
})
it('リプレイでセッションIDと送信済み件数を更新しtimeoutの空解答も記録する', async () => {
  const service = analytics()
  await startQuiz()
  store.recordResult(1, false, '東京', [], true, { timesUntilPress: [], submissionTypes: [] })
  store.transitionToState(GameState.FINISHED)
  await flush()
  useSettingsStore().setDisableSeekbarOverride(false)
  await flush()
  expect(service.logSettingChanged).not.toHaveBeenCalled()
  // captureと子のclickリスナーが同じ偽時計時刻にならないよう、描画後の操作にする。
  await vi.advanceTimersByTimeAsync(1)
  host.querySelector<HTMLButtonElement>('.replay-button')!.click()
  await flush()
  expect(store.currentState).toBe(GameState.READY)
  space()
  await flush()
  const starts = vi.mocked(service.logQuizSessionStarted).mock.calls
  expect(starts).toHaveLength(2)
  expect(starts[1][0].quizSessionId).not.toBe(starts[0][0].quizSessionId)
  expect(starts[1][0].seekAllowed).toBe(true)
  store.setCurrentQuestionIndex(0)
  store.initializeForQuestion()
  store.recordButtonPress(0.4)
  store.transitionToState(GameState.ANSWERING)
  store.handleAnswerSubmit('', 'timeout')
  store.recordResult(1, false, '東京', [''], false)
  await flush()
  expect(service.logAnswerSubmitted).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      quizSessionId: starts[1][0].quizSessionId,
      submissionType: 'timeout',
      answer: '',
      isCorrect: false,
      isFinalAttempt: true,
      timeUntilPressSec: 0.4,
    }),
  )
  expect(service.logQuestionAnswered).toHaveBeenCalledTimes(2)
  expect(service.logQuestionAnswered).toHaveBeenLastCalledWith(
    expect.objectContaining({
      result: 'incorrect',
      attemptsUsed: 1,
      quizSessionId: starts[1][0].quizSessionId,
    }),
  )
})

it('App終了後のストア変更ではAnalyticsを送信しない', async () => {
  const service = analytics()
  await startQuiz()
  app.unmount()
  isMounted = false
  useSettingsStore().setDisableSeekbarOverride(false)
  store.recordResult(1, false, '東京', [], true, { timesUntilPress: [], submissionTypes: [] })
  store.transitionToState(GameState.FINISHED)
  await flush()
  expect(service.logQuizSessionStarted).toHaveBeenCalledTimes(1)
  expect(service.logSettingChanged).not.toHaveBeenCalled()
  expect(service.logQuestionAnswered).not.toHaveBeenCalled()
  expect(service.logQuizSessionCompleted).not.toHaveBeenCalled()
})

it('設定からテーマ選択へ移っても停止を維持し、閉じたら再生する', async () => {
  const player = await vi.mocked(createYouTubePlayerManager).mock.results.at(-1)!.value
  startButton().click()
  await flush()
  space()
  await flush()
  host.querySelector<HTMLButtonElement>('[aria-label="設定を開く"]')!.click()
  await flush()
  vi.mocked(player.playVideo).mockClear()
  const settings = Array.from(document.querySelectorAll('[role="dialog"][aria-label="設定"]')).at(
    -1,
  )!
  settings.querySelector<HTMLButtonElement>('.theme-button')!.click()
  await flush()
  expect(player.playVideo).not.toHaveBeenCalled()
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await flush()
  expect(player.playVideo).toHaveBeenCalledTimes(1)
})

it('タッチ端末の動画非表示はプレイヤーを残して領域を畳み、解答終了で戻す', async () => {
  app.unmount()
  vi.mocked(window.matchMedia).mockImplementation(
    (query) =>
      ({
        matches: query === '(pointer: coarse)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }) as unknown as MediaQueryList,
  )
  const pinia = createPinia()
  app = createApp(App).use(pinia)
  app.mount(host)
  store = useGameStore(pinia)
  await flush()
  useDebugStore().setHideVideoPlayerDuringAnswerOverride(true)
  startButton().click()
  await flush()
  const player = host.querySelector('#youtube-player-element')
  store.transitionToState(GameState.ANSWERING)
  await flush()
  const area = host.querySelector<HTMLElement>('.video-player-container')!
  expect(area.style.display).not.toBe('none')
  expect(host.querySelector('.video-player-wrapper')?.classList.contains('is-answering')).toBe(
    false,
  )
  expect(host.querySelector('.answering-placeholder')).toBeNull()
  expect(area.classList.contains('is-collapsed')).toBe(true)
  expect(area.hasAttribute('inert')).toBe(true)
  expect(host.querySelector('#youtube-player-element')).toBe(player)
  store.transitionToState(GameState.QUESTIONING)
  await flush()
  expect(area.classList.contains('is-collapsed')).toBe(false)
  expect(area.hasAttribute('inert')).toBe(false)
})
it('タッチ端末でも押下直後はフォーカスせず500ms後の解答開始に合わせて移す', async () => {
  app.unmount()
  vi.mocked(window.matchMedia).mockImplementation(
    (query) =>
      ({
        matches: query === '(pointer: coarse)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }) as unknown as MediaQueryList,
  )
  const pinia = createPinia()
  app = createApp(App).use(pinia)
  app.mount(host)
  store = useGameStore(pinia)
  await flush()
  startButton().click()
  await flush()
  store.setCurrentQuestionIndex(0)
  store.transitionToState(GameState.QUESTIONING)
  await flush()
  const input = host.querySelector<HTMLInputElement>('.answer-input')!
  const focus = vi.spyOn(input, 'focus')
  space()
  await flush()
  expect(focus).not.toHaveBeenCalled()
  vi.advanceTimersByTime(499)
  await flush()
  expect(focus).not.toHaveBeenCalled()
  expect(input.disabled).toBe(true)
  vi.advanceTimersByTime(1)
  await flush()
  expect(input.disabled).toBe(false)
  expect(focus).toHaveBeenCalledOnce()
})

it('iOSではタップ内でフォーカスし、追加の演出待ちなしで解答を開始する', async () => {
  const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone')
  try {
    startButton().click()
    await flush()
    store.setCurrentQuestionIndex(0)
    store.transitionToState(GameState.QUESTIONING)
    await flush()
    const input = host.querySelector<HTMLInputElement>('.answer-input')!
    const focus = vi.spyOn(input, 'focus')
    const button = host.querySelector<HTMLButtonElement>('.quiz-button')!
    await vi.advanceTimersByTimeAsync(1)
    button.focus()
    button.click()
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(input.disabled).toBe(false)
    vi.advanceTimersByTime(101)
    await flush()
    expect(store.currentState).toBe(GameState.ANSWERING)
    expect(document.activeElement).toBe(input)
  } finally {
    agent.mockRestore()
  }
})

it.each([GameState.WAITING, GameState.TALKING])(
  '%sへの遷移時は入力を無効化・除去する前にフォーカスを外す',
  async (nextState) => {
    startButton().click()
    await flush()
    store.setCurrentQuestionIndex(0)
    store.transitionToState(GameState.ANSWERING)
    await flush()
    const input = host.querySelector<HTMLInputElement>('.answer-input')!
    input.focus()
    expect(document.activeElement).toBe(input)
    const disabledAtFocusOut: boolean[] = []
    input.addEventListener('focusout', () => disabledAtFocusOut.push(input.disabled))
    store.transitionToState(nextState)
    await flush()
    expect(disabledAtFocusOut).toEqual([false])
    expect(document.activeElement).not.toBe(input)
    if (nextState === GameState.WAITING) expect(input.disabled).toBe(true)
    else expect(input.isConnected).toBe(false)
  },
)

it('動画非表示時は直前のボタン領域高を保持し、通常表示へ戻すと解除する', async () => {
  startButton().click()
  await flush()
  useDebugStore().setHideVideoPlayerDuringAnswerOverride(true)
  store.setCurrentQuestionIndex(0)
  store.transitionToState(GameState.QUESTIONING)
  await flush()
  const button = host.querySelector<HTMLElement>('.quiz-button-container')!
  let height = 350
  const bounds = vi
    .spyOn(button, 'getBoundingClientRect')
    .mockImplementation(() => ({ height }) as DOMRect)
  try {
    store.transitionToState(GameState.ANSWERING)
    await flush()
    const area = host.querySelector<HTMLElement>('.game-ui')!
    expect(area.style.getPropertyValue('--answer-button-height')).toBe('350px')
    height = 180
    window.dispatchEvent(new Event('resize'))
    await flush()
    expect(area.style.getPropertyValue('--answer-button-height')).toBe('350px')
    store.transitionToState(GameState.WAITING)
    await flush()
    expect(area.style.getPropertyValue('--answer-button-height')).toBe('')
  } finally {
    bounds.mockRestore()
  }
})

it('iOSでは同期フォーカスでキーボードが開く前にボタン領域高を保存する', async () => {
  const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone')
  startButton().click()
  await flush()
  useDebugStore().setHideVideoPlayerDuringAnswerOverride(true)
  store.setCurrentQuestionIndex(0)
  store.transitionToState(GameState.QUESTIONING)
  await flush()
  let height = 360
  const button = host.querySelector<HTMLElement>('.quiz-button-container')!
  const bounds = vi
    .spyOn(button, 'getBoundingClientRect')
    .mockImplementation(() => ({ height }) as DOMRect)
  const focus = vi
    .spyOn(host.querySelector<HTMLInputElement>('.answer-input')!, 'focus')
    .mockImplementation(() => {
      height = 180
    })
  try {
    space()
    vi.advanceTimersByTime(101)
    await flush()
    expect(
      host.querySelector<HTMLElement>('.game-ui')!.style.getPropertyValue('--answer-button-height'),
    ).toBe('360px')
  } finally {
    agent.mockRestore()
    bounds.mockRestore()
    focus.mockRestore()
  }
})

/** ページの再読み込みに相当する。localStorage だけを引き継いで App を作り直す */
async function reload() {
  window.dispatchEvent(new Event('pagehide'))
  app.unmount()
  document
    .querySelectorAll('.start-dialog, .pwa-update-layer')
    .forEach((element) => element.remove())
  const pinia = createPinia()
  app = createApp(App).use(pinia)
  app.mount(host)
  store = useGameStore(pinia)
  await flush()
  expect(store.currentState).toBe(GameState.READY)
}
async function currentPlayer() {
  return vi.mocked(createYouTubePlayerManager).mock.results.at(-1)!.value
}
/** シークと判定されない刻みで、動画を指定位置まで進める */
async function playTo(time: number) {
  const player = await currentPlayer()
  await vi.advanceTimersByTimeAsync(STARTUP_GRACE_MS)
  for (let t = player.getCurrentTime(); t < time; ) {
    t = Math.min(time, t + 0.5)
    player.seekTo(t)
    await vi.advanceTimersByTimeAsync(TIME_UPDATE_INTERVAL_MS)
  }
  await flush()
}
const attempts = { timesUntilPress: [1.5], submissionTypes: ['manual' as const] }
function dialogText() {
  return document.querySelector('.start-dialog:not([inert])')?.textContent ?? ''
}

it('途中経過がなければ開始窓を表示し、閉じた後はタブ復帰でも再表示しない', async () => {
  expect(dialogText()).toContain('早押しで勝負に参加')
  expect(dialogText()).toContain('動画や早押しボタンの音が鳴ります')
  expect(document.activeElement).toBe(document.querySelector('.start-dialog'))
  document.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
  )
  expect(document.activeElement).toBe(startButton())
  await startQuiz()
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('pageshow'))
  await flush()
  expect(dialogText()).toBe('')
})

it('再読み込み後に「続きから」で結果と位置を復元し、解析イベントを重複させない', async () => {
  await startQuiz()
  const sessionId = store.quizSessionId
  store.recordResult(1, true, '東京', ['東京'], false, attempts)
  await playTo(27)
  await reload()
  const service = analytics()
  const player = await currentPlayer()
  expect(dialogText()).toContain('前回の続きがあります')
  expect(dialogText().replace(/\s/g, '')).toContain('1/3問終了正解1問')
  expect(dialogText()).not.toContain('スキップ')

  startButton().click()
  // iOSの再生許可のため、タップの同期処理内で再生まで進める
  expect(player.seekTo).toHaveBeenLastCalledWith(27)
  expect(player.playVideo).toHaveBeenCalledOnce()
  await flush()
  expect(store.currentState).toBe(GameState.TALKING)
  expect(store.correctCount).toBe(1)
  expect(store.quizSessionId).toBe(sessionId)
  expect(service.logQuizSessionStarted).not.toHaveBeenCalled()
  expect(service.logQuestionAnswered).not.toHaveBeenCalled()

  store.recordResult(2, false, '大阪', [], true, { timesUntilPress: [], submissionTypes: [] })
  await flush()
  expect(service.logQuestionAnswered).toHaveBeenCalledOnce()
  expect(service.logQuestionAnswered).toHaveBeenCalledWith(
    expect.objectContaining({ quizSessionId: sessionId, questionIndex: 1 }),
  )
  expect(loadProgress('sample', quizFixture())?.results).toHaveLength(2)
})

it('「最初から」は記録を消して開始待ちに戻し、新しいセッションとして始める', async () => {
  await startQuiz()
  store.recordResult(1, true, '東京', ['東京'], false, attempts)
  await flush()
  await reload()
  document.querySelector<HTMLButtonElement>('.restart-button')!.click()
  await flush()
  expect(store.currentState).toBe(GameState.READY)
  expect(store.results).toEqual([])
  expect(loadProgress('sample', quizFixture())).toBeNull()
  space()
  await flush()
  expect(analytics().logQuizSessionStarted).toHaveBeenCalledOnce()
})

it('窓で選ぶ前の再読み込みでは記録を残し、結果画面に到達したら消す', async () => {
  await startQuiz()
  store.recordResult(1, true, '東京', ['東京'], false, attempts)
  await flush()
  await reload()
  await reload()
  expect(dialogText()).toContain('前回の続きがあります')
  startButton().click()
  await flush()
  store.transitionToState(GameState.FINISHED)
  await flush()
  expect(loadProgress('sample', quizFixture())).toBeNull()
})

it('1問目の途中で中断すると、窓でスキップを案内して記録した位置から再開する', async () => {
  await startQuiz()
  const sessionId = store.quizSessionId
  await playTo(12)
  expect(store.currentState).toBe(GameState.QUESTIONING)
  await reload()
  const service = analytics()
  const player = await currentPlayer()
  expect(dialogText().replace(/\s/g, '')).toContain(
    '途中だった第1問はスキップとなり、次の問題から解答できます',
  )
  startButton().click()
  expect(player.seekTo).toHaveBeenLastCalledWith(12)
  await flush()
  expect(store.currentState).toBe(GameState.TALKING)
  // 確定済みの結果がなくても、中断前のセッションの続きとして扱う
  expect(store.quizSessionId).toBe(sessionId)
  expect(service.logQuizSessionStarted).not.toHaveBeenCalled()
  expect(service.logQuestionAnswered).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ questionIndex: 0, result: 'skipped' }),
  )
  await playTo(30)
  expect(store.currentState).toBe(GameState.QUESTIONING)
  expect(store.currentQuestionNumber).toBe(2)
})

it('再生位置は一定間隔と画面を離れる時に保存し、再生前は保存しない', async () => {
  await startQuiz()
  await vi.advanceTimersByTimeAsync(5000)
  expect(loadProgress('sample', quizFixture())).toBeNull()
  await playTo(5)
  await vi.advanceTimersByTimeAsync(PROGRESS_SAVE_INTERVAL_MS)
  expect(loadProgress('sample', quizFixture())).toMatchObject({ results: [], videoTime: 5 })
  await playTo(5.5)
  window.dispatchEvent(new Event('pagehide'))
  expect(loadProgress('sample', quizFixture())?.videoTime).toBe(5.5)
})

it('更新通知の表示中は開始窓も操作を受け付けず、閉じると窓へ戻る', async () => {
  needRefresh.value = true
  await flush()
  const layer = document.querySelector<HTMLElement>('.pwa-update-layer')!
  expect(layer.closest('[inert]')).toBeNull()
  expect(startButton().closest('[inert]')).not.toBeNull()
  startButton().click()
  await flush()
  expect(document.querySelector('.start-dialog')).not.toBeNull()
  layer.querySelector<HTMLButtonElement>('.pwa-update-dismiss')!.click()
  await flush()
  expect(startButton().closest('[inert]')).toBeNull()
  startButton().click()
  await flush()
  space()
  await flush()
  expect(store.currentState).toBe(GameState.TALKING)
})

it('開始待ちの更新通知はSpaceでの開始を止め、閉じると早押し操作へ戻す', async () => {
  startButton().click()
  await flush()
  needRefresh.value = true
  await flush()
  space()
  await flush()
  expect(store.currentState).toBe(GameState.READY)
  document.querySelector<HTMLButtonElement>('.pwa-update-dismiss')!.click()
  await flush()
  expect(document.activeElement?.closest('.game-ui')).not.toBeNull()
  space()
  await flush()
  expect(store.currentState).toBe(GameState.TALKING)
})

it('プレイ中は更新通知を保留し、終了後に表示する', async () => {
  startButton().click()
  await flush()
  space()
  needRefresh.value = true
  await flush()
  expect(document.querySelector('.pwa-update-layer')).toBeNull()
  for (const state of [
    GameState.TALKING,
    GameState.QUESTIONING,
    GameState.ANSWERING,
    GameState.WAITING,
    GameState.REVEALING,
  ]) {
    store.currentState = state
    await nextTick()
    expect(document.querySelector('.pwa-update-layer')).toBeNull()
  }
  store.currentState = GameState.FINISHED
  await flush()
  expect(document.querySelector('.pwa-update-layer')).not.toBeNull()
})

it('最後の問題の途中なら、次の問題を案内せずスキップだけを伝える', async () => {
  saveProgress('sample', quizFixture(), { results: [], videoTime: 55, quizSessionId: 'saved' })
  await reload()
  expect(dialogText().replace(/\s/g, '')).toContain('途中だった第3問はスキップとなります')
  expect(dialogText()).not.toContain('次の問題から')
})
