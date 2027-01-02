// ゲーム状態管理用のPiniaストア
import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import { GameState, ButtonState } from '@/types'
import type { QuizData, QuestionResult, QuizProgress, QuizSettings } from '@/types'
import { validate } from '@/services/answerValidator'
import { useDebugStore } from '@/stores/debugStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { logger } from '@/utils/logger'

export const useGameStore = defineStore('game', () => {
  // ============================================================================
  // State
  // ============================================================================

  // ゲーム状態
  const currentState = ref<GameState>(GameState.LOADING)
  const buttonState = ref<ButtonState>(ButtonState.STANDBY)

  // クイズデータ
  const quizData = ref<QuizData | null>(null)

  // 進行状況
  const currentQuestionIndex = ref(-1) // -1: 問題開始前, 0~: 配列インデックス
  const correctCount = ref(0)
  const incorrectCount = ref(0)

  // 解答状態
  const remainingAttempts = ref(2) // デフォルト値
  const answerTimeRemaining = ref(10) // デフォルト値（秒）
  const answerInput = ref('')
  const answerResult = ref<'correct' | 'incorrect' | null>(null)
  const pendingUserAnswers = ref<string[]>([]) // 問題単位の解答履歴
  const pendingTimesUntilPress = ref<number[]>([]) // 問題単位の押下タイミング（解答権を得るまでの秒。pendingUserAnswersと同じライフサイクル）
  const pendingSubmissionTypes = ref<('manual' | 'timeout')[]>([]) // 問題単位の送信種別（pendingUserAnswersと同じライフサイクル）

  // 結果
  const results = ref<QuestionResult[]>([])

  // プレイの識別子（Analytics用）。リセットまで保持し、中断復帰では保存した値を引き継ぐ
  const quizSessionId = ref('')
  // 中断復帰で復元した結果の件数（Analyticsへの二重送信を防ぐ）
  const restoredResultCount = ref(0)

  // ============================================================================
  // Getters
  // ============================================================================

  // 総問題数（quizDataがない場合は0を返す）
  const totalQuestions = computed(() => {
    if (!quizData.value) {
      return 0
    }
    return quizData.value.questions.length
  })

  // UI表示用の問題番号（GameInfo.vueのcurrentQuestionNumber propsに対応）
  // 0: 問題開始前, 1~: 問題番号（1-indexed）
  const currentQuestionNumber = computed(() => {
    return currentQuestionIndex.value === -1 ? 0 : currentQuestionIndex.value + 1
  })

  // 現在の問題データ
  const currentQuestionData = computed(() => {
    if (!quizData.value || currentQuestionIndex.value < 0) return null
    return quizData.value.questions[currentQuestionIndex.value]
  })

  // ボタン表示状態
  const isButtonVisible = computed(() => {
    return currentState.value !== GameState.LOADING && currentState.value !== GameState.FINISHED
  })

  // ボタン有効状態
  const isButtonEnabled = computed(() => {
    return (
      (currentState.value === GameState.READY || currentState.value === GameState.QUESTIONING) &&
      buttonState.value === ButtonState.STANDBY
    )
  })

  // 早押し受理後、押下・点灯演出を見せている待ち時間。
  const isAnswerPending = computed(
    () =>
      currentState.value === GameState.QUESTIONING &&
      (buttonState.value === ButtonState.PUSHED || buttonState.value === ButtonState.RELEASED),
  )

  // ボタンチェックの押下から動画の再生開始（TALKING遷移）までの待ち時間。
  // チェックOFFでは押下と同時にTALKINGへ進むため、trueにならない。
  const isVideoStartPending = computed(
    () =>
      currentState.value === GameState.READY &&
      (buttonState.value === ButtonState.PUSHED || buttonState.value === ButtonState.RELEASED),
  )

  // 解答入力無効状態（入力欄の制御用）
  const isInputDisabled = computed(() => {
    return currentState.value !== GameState.ANSWERING
  })

  // ガイドテキスト
  const guideText = computed(() => {
    switch (currentState.value) {
      case GameState.LOADING:
        return '読み込み中...'
      case GameState.READY:
        return isVideoStartPending.value ? '動画の再生をはじめます' : 'ボタンを押してクイズを開始'
      case GameState.TALKING:
        // 1問目開始前のシークで問題を飛ばした場合も結果が記録されるため「次の問題」扱いにする
        return currentQuestionIndex.value === -1 && results.value.length === 0
          ? '問題の開始をお待ちください'
          : '次の問題をお待ちください'
      default:
        return ''
    }
  })

  // ボタンチェック演出の実効値（ユーザー上書き > クイズデータの設定。省略時 false）
  const isButtonCheckEnabled = computed(() => {
    const settingsStore = useSettingsStore()
    return settingsStore.buttonCheckOverride ?? quizData.value?.settings.buttonCheckEnabled ?? false
  })

  // 実効クイズ設定（debug=true のデータのみ debugStore の上書きを適用する。Task 29）
  const effectiveSettings = computed<QuizSettings | null>(() => {
    if (!quizData.value) return null
    const s = quizData.value.settings
    if (!s.debug) return s

    const debugStore = useDebugStore()
    return {
      ...s,
      answerTimeLimit: debugStore.answerTimeLimitOverride ?? s.answerTimeLimit,
      maxAttempts: debugStore.maxAttemptsOverride ?? s.maxAttempts,
      jumpToRevealPeriod: debugStore.jumpToRevealPeriodOverride ?? s.jumpToRevealPeriod,
      hideVideoPlayerDuringAnswer:
        debugStore.hideVideoPlayerDuringAnswerOverride ?? s.hideVideoPlayerDuringAnswer,
    }
  })

  // GamePanelのモード
  const gamePanelMode = computed<'guide' | 'answer'>(() => {
    return currentState.value === GameState.LOADING ||
      currentState.value === GameState.READY ||
      currentState.value === GameState.TALKING
      ? 'guide'
      : 'answer'
  })

  // ============================================================================
  // Actions
  // ============================================================================

  /**
   * ゲーム状態を遷移する
   */
  function transitionToState(newState: GameState) {
    logger.log(`[GameStore] State transition: ${currentState.value} -> ${newState}`)
    currentState.value = newState

    // 状態に応じたボタン状態の更新
    updateButtonStateForGameState(newState)
  }

  /**
   * ゲーム状態に応じてボタン状態を更新
   */
  function updateButtonStateForGameState(state: GameState) {
    switch (state) {
      case GameState.READY:
      case GameState.QUESTIONING:
        if (
          buttonState.value === ButtonState.DISABLED ||
          buttonState.value === ButtonState.RELEASED
        ) {
          buttonState.value = ButtonState.STANDBY
        }
        break
      case GameState.WAITING:
      case GameState.REVEALING:
      case GameState.TALKING:
        if (
          buttonState.value === ButtonState.STANDBY ||
          buttonState.value === ButtonState.RELEASED
        ) {
          buttonState.value = ButtonState.DISABLED
        }
        break
      case GameState.LOADING:
      case GameState.FINISHED:
        // ボタン非表示（ButtonStateの管理は不要）
        break
    }
  }

  /**
   * 結果を記録する（全ての結果記録の唯一の窓口）
   * @param questionNumber 問題番号（1-indexed）
   * @param isCorrect 正解かどうか
   * @param correctAnswer 正解文字列
   * @param userAnswers ユーザーの解答履歴
   * @param skipped スキップされた問題かどうか
   */
  function recordResult(
    questionNumber: number,
    isCorrect: boolean,
    correctAnswer: string,
    userAnswers: string[],
    skipped: boolean,
    attempts: Pick<QuestionResult, 'timesUntilPress' | 'submissionTypes'> = {
      timesUntilPress: pendingTimesUntilPress.value,
      submissionTypes: pendingSubmissionTypes.value,
    },
  ): void {
    // 既に記録済みの場合はスキップ
    if (results.value.some((r) => r.questionNumber === questionNumber)) return

    if (isCorrect) {
      correctCount.value++
    } else if (!skipped && userAnswers.length > 0) {
      // 解答試行があった不正解（タイムアウトの空文字送信を含む）
      incorrectCount.value++
    }

    results.value.push({
      questionNumber,
      isCorrect,
      correctAnswer,
      userAnswers,
      skipped,
      timesUntilPress: [...attempts.timesUntilPress],
      submissionTypes: [...attempts.submissionTypes],
    })
  }

  /**
   * ボタン押下タイミングを記録する（解答権を得るまでの秒。Analytics用）
   * pendingUserAnswersと同じライフサイクルでクリアされる
   */
  function recordButtonPress(timeUntilPress: number): void {
    pendingTimesUntilPress.value.push(timeUntilPress)
  }

  /**
   * 記録済みの結果を削除する（巻き戻り補正でskipped結果をクリアする用途）
   * skipped結果はスコアに影響しないため、スコア巻き戻しは不要
   */
  function removeResult(questionNumber: number): void {
    const index = results.value.findIndex((r) => r.questionNumber === questionNumber)
    if (index !== -1) {
      results.value.splice(index, 1)
    }
  }

  /**
   * 保存した途中経過を復元する。スコアは結果から数え直す
   */
  function restoreProgress(progress: QuizProgress): void {
    results.value = []
    correctCount.value = 0
    incorrectCount.value = 0
    for (const r of progress.results) {
      recordResult(r.questionNumber, r.isCorrect, r.correctAnswer, [...r.userAnswers], r.skipped, r)
    }
    quizSessionId.value = progress.quizSessionId
    restoredResultCount.value = results.value.length
  }

  function setQuizSessionId(id: string): void {
    quizSessionId.value = id
  }

  /**
   * 解答送信処理
   * @returns 判定結果（isCorrect: 正解か, isFinal: この問題の解答が確定したか）。ANSWERING以外ではnull
   */
  function handleAnswerSubmit(
    answer: string,
    submissionType: 'manual' | 'timeout' = 'manual',
  ): { isCorrect: boolean; isFinal: boolean } | null {
    if (currentState.value !== GameState.ANSWERING) return null

    const question = currentQuestionData.value
    if (!question) return null

    logger.log(`[GameStore] Answer submitted: ${answer}`)

    const isCorrect = validate(answer, question.answers)

    // 解答履歴に追加
    pendingUserAnswers.value.push(answer)
    pendingSubmissionTypes.value.push(submissionType)

    if (isCorrect) {
      // 正解（answerInput は結果表示中も残し、次の問題の initializeForQuestion でクリアする）
      answerResult.value = 'correct'

      // 結果を記録
      recordResult(
        question.index + 1,
        true,
        question.answers[0],
        [...pendingUserAnswers.value],
        false,
      )

      logger.log(`[GameStore] Correct! Score: ${correctCount.value}`)

      // 遷移は answerFlowController.resumeVideoAfterAnswer で一元決定する
      return { isCorrect: true, isFinal: true }
    }

    // 不正解
    remainingAttempts.value--
    answerResult.value = 'incorrect'

    if (remainingAttempts.value <= 0) {
      // 残り回数なし → 不正解確定（answerInput は結果表示中も残す）

      // 結果を記録
      recordResult(
        question.index + 1,
        false,
        question.answers[0],
        [...pendingUserAnswers.value],
        false,
      )

      logger.log(`[GameStore] Incorrect (no attempts left). Score: ${incorrectCount.value}`)

      // 遷移は answerFlowController.resumeVideoAfterAnswer で一元決定する
      return { isCorrect: false, isFinal: true }
    }

    // 残り回数あり → リトライ可能（QUESTIONING 復帰は controller が担う）
    // answerResult は 'incorrect' のまま維持し、次の解答時に上書きする（Task 21-3）
    // answerInput も残す（リトライ時に修正して再送信できる）
    logger.log(`[GameStore] Incorrect. Remaining attempts: ${remainingAttempts.value}`)
    return { isCorrect: false, isFinal: false }
  }

  /**
   * 問題開始時の状態初期化
   * onStart() から呼ばれ、問題単位でリセットが必要な状態を初期化する
   */
  function initializeForQuestion() {
    remainingAttempts.value = effectiveSettings.value?.maxAttempts ?? 2
    answerTimeRemaining.value = effectiveSettings.value?.answerTimeLimit ?? 10
    answerInput.value = ''
    answerResult.value = null
    pendingUserAnswers.value = []
    pendingTimesUntilPress.value = []
    pendingSubmissionTypes.value = []
  }

  /**
   * ボタン状態を設定する
   */
  function setButtonState(state: ButtonState): void {
    logger.log(`[GameStore] Button state: ${buttonState.value} -> ${state}`)
    buttonState.value = state
  }

  /**
   * 前回の正誤表示をクリアする（リトライの解答アクション開始時に呼ぶ。Task 21-3）
   */
  function clearAnswerResult(): void {
    answerResult.value = null
  }

  /**
   * answerTimeRemaining を制限時間初期値にリセットする
   */
  function resetAnswerTime(): void {
    answerTimeRemaining.value = effectiveSettings.value?.answerTimeLimit ?? 10
    logger.log(`[GameStore] Answer time reset to: ${answerTimeRemaining.value}`)
  }

  /**
   * answerTimeRemaining を経過秒数分減らし、減算後の値を返す
   */
  function decrementAnswerTime(seconds = 1): number {
    answerTimeRemaining.value -= seconds
    return answerTimeRemaining.value
  }

  /**
   * currentQuestionIndex を設定する
   */
  function setCurrentQuestionIndex(index: number): void {
    logger.log(`[GameStore] currentQuestionIndex: ${currentQuestionIndex.value} -> ${index}`)
    currentQuestionIndex.value = index
  }

  /**
   * 解答入力更新処理
   */
  function updateAnswerInput(value: string) {
    answerInput.value = value
  }

  /**
   * クイズデータを設定
   */
  function setQuizData(data: QuizData) {
    quizData.value = data
    logger.log(`[GameStore] Quiz data loaded: ${data.questions.length} questions`)

    // 設定値を適用
    remainingAttempts.value = data.settings.maxAttempts
    answerTimeRemaining.value = data.settings.answerTimeLimit
  }

  /**
   * ゲームをリセット
   */
  function resetGame() {
    currentState.value = GameState.LOADING
    buttonState.value = ButtonState.STANDBY
    currentQuestionIndex.value = -1
    correctCount.value = 0
    incorrectCount.value = 0
    answerInput.value = ''
    answerResult.value = null
    pendingUserAnswers.value = []
    pendingTimesUntilPress.value = []
    pendingSubmissionTypes.value = []
    results.value = []
    quizSessionId.value = ''
    restoredResultCount.value = 0
  }

  return {
    // State
    currentState,
    buttonState,
    quizData,
    currentQuestionIndex,
    correctCount,
    incorrectCount,
    remainingAttempts,
    answerTimeRemaining,
    answerInput,
    answerResult,
    pendingUserAnswers,
    pendingTimesUntilPress,
    pendingSubmissionTypes,
    results,
    quizSessionId,
    restoredResultCount,
    // Getters
    totalQuestions,
    currentQuestionNumber,
    currentQuestionData,
    isButtonVisible,
    isButtonEnabled,
    isInputDisabled,
    isAnswerPending,
    isVideoStartPending,
    guideText,
    gamePanelMode,
    effectiveSettings,
    isButtonCheckEnabled,
    // Actions
    transitionToState,
    recordResult,
    recordButtonPress,
    removeResult,
    restoreProgress,
    setQuizSessionId,
    handleAnswerSubmit,
    updateAnswerInput,
    initializeForQuestion,
    setButtonState,
    clearAnswerResult,
    resetAnswerTime,
    decrementAnswerTime,
    setCurrentQuestionIndex,
    setQuizData,
    resetGame,
  }
})
