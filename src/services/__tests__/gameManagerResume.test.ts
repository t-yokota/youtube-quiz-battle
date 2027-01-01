import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createGameManager } from '../gameManager'
import { useGameStore } from '@/stores/gameStore'
import { fakePlayer, quizFixture } from '@/__tests__/helpers/gameFixture'
import { GameState, type QuestionResult } from '@/types'

function result(questionNumber: number, isCorrect = true): QuestionResult {
  return {
    questionNumber,
    isCorrect,
    correctAnswer: '',
    userAnswers: ['a'],
    skipped: false,
    timesUntilPress: [1],
    submissionTypes: ['manual'],
  }
}

describe('GameManager.resumeProgress', () => {
  let store: ReturnType<typeof useGameStore>
  beforeEach(() => {
    setActivePinia(createPinia())
    store = useGameStore()
  })
  function resume(results: QuestionResult[], quizData = quizFixture()) {
    store.setQuizData(quizData)
    const fake = fakePlayer()
    const manager = createGameManager(fake.player, quizData, store)
    store.transitionToState(GameState.READY)
    manager.resumeProgress({ results, quizSessionId: 's' })
    return { ...fake, manager }
  }

  it('確定済みの問題を再出題せず、次の問題から続ける', () => {
    const { manager, player } = resume([result(1), result(2, false)])
    expect(player.seekTo).toHaveBeenLastCalledWith(44)
    expect([store.correctCount, store.incorrectCount, store.currentQuestionNumber]).toEqual([
      1, 1, 2,
    ])
    manager.updateVideoTime(0) // シーク反映前の古い時刻通知
    for (const time of [44, 44.9, 45.5, 46, 47, 48, 49]) manager.updateVideoTime(time)
    expect(store.currentState).toBe(GameState.TALKING)
    expect(store.results).toHaveLength(2)
    manager.updateVideoTime(50)
    expect(store.currentState).toBe(GameState.QUESTIONING)
    expect(store.currentQuestionNumber).toBe(3)
  })

  it('次の問題が直前の終了と同時に始まっても出題する', () => {
    const quizData = quizFixture()
    quizData.questions[1].startTime = quizData.questions[0].endTime
    const { manager } = resume([result(1)], quizData)
    for (const time of [24, 24.5, 25.1]) manager.updateVideoTime(time)
    expect(store.currentState).toBe(GameState.QUESTIONING)
    expect(store.currentQuestionNumber).toBe(2)
  })

  it('正解発表が短い問題では発表の開始より前に戻らない', () => {
    const quizData = quizFixture()
    quizData.questions[0].revealTime = 24.6
    expect(resume([result(1)], quizData).player.seekTo).toHaveBeenLastCalledWith(24.6)
  })

  it('全問確定済みなら再生せず結果を表示する', () => {
    const { player } = resume([result(1), result(2), result(3)])
    expect(store.currentState).toBe(GameState.FINISHED)
    expect(player.playVideo).not.toHaveBeenCalled()
  })

  it('READY以外では何もしない', () => {
    const { manager } = resume([result(1)])
    manager.resumeProgress({ results: [result(1), result(2)], quizSessionId: 'x' })
    expect(store.results).toHaveLength(1)
    expect(store.quizSessionId).toBe('s')
  })
})
