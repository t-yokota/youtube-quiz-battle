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
  function resume(results: QuestionResult[], videoTime: number, quizData = quizFixture()) {
    store.setQuizData(quizData)
    const fake = fakePlayer()
    const manager = createGameManager(fake.player, quizData, store)
    store.transitionToState(GameState.READY)
    manager.resumeProgress({ results, videoTime, quizSessionId: 's' })
    expect(fake.player.seekTo).toHaveBeenLastCalledWith(videoTime)
    expect(fake.player.playVideo).toHaveBeenCalledOnce()
    return { ...fake, manager }
  }

  it('問題の間なら記録した位置から再開し、次の問題を出題する', () => {
    const { manager } = resume([result(1), result(2, false)], 47)
    expect([store.correctCount, store.incorrectCount, store.currentQuestionNumber]).toEqual([
      1, 1, 2,
    ])
    manager.updateVideoTime(0) // シーク反映前の古い時刻通知
    for (const time of [47, 48, 49]) manager.updateVideoTime(time)
    expect(store.currentState).toBe(GameState.TALKING)
    expect(store.results).toHaveLength(2)
    manager.updateVideoTime(50)
    expect(store.currentState).toBe(GameState.QUESTIONING)
    expect(store.currentQuestionNumber).toBe(3)
  })

  it('1問目の前なら記録した位置から再開し、1問目を出題する', () => {
    const { manager } = resume([], 9.5)
    expect(store.currentQuestionNumber).toBe(0)
    manager.updateVideoTime(9.5)
    manager.updateVideoTime(10)
    expect(store.currentState).toBe(GameState.QUESTIONING)
    expect(store.results).toEqual([])
  })

  it.each([30, 35, 39.9])('問題の途中(%s秒)ならスキップにし、次の問題から解答できる', (time) => {
    const quizData = quizFixture()
    quizData.questions[1].othersAnsweringPeriods = [{ startTime: 36, endTime: 38 }]
    const { manager } = resume([result(1)], time, quizData)
    expect(store.results[1]).toMatchObject({ questionNumber: 2, skipped: true, isCorrect: false })
    expect([store.incorrectCount, store.currentQuestionNumber]).toEqual([0, 2])
    for (let t = time; t < 50; t += 0.5) {
      manager.updateVideoTime(t)
      expect(store.currentState).toBe(GameState.TALKING)
    }
    manager.updateVideoTime(50)
    expect(store.currentState).toBe(GameState.QUESTIONING)
    expect(store.results).toHaveLength(2)
  })

  it('解答が確定した問題の途中なら、結果を変えずに続ける', () => {
    resume([result(1), result(2)], 35)
    expect(store.results).toHaveLength(2)
    expect(store.results[1].skipped).toBe(false)
  })

  it.each([
    ['最後の問題の途中', [result(1), result(2)], 55],
    ['最後の正解発表中', [result(1), result(2), result(3)], 62],
  ])('%sなら動画の続きを再生してから結果を表示する', (_name, results, time) => {
    const { manager } = resume(results, time)
    for (let t = time; t < 65; t += 0.5) manager.updateVideoTime(t)
    expect(store.currentState).toBe(GameState.TALKING)
    manager.updateVideoTime(65)
    expect(store.currentState).toBe(GameState.FINISHED)
    expect(store.results).toHaveLength(3)
  })

  it('READY以外では何もしない', () => {
    const { manager } = resume([result(1)], 27)
    manager.resumeProgress({
      results: [result(1), result(2)],
      videoTime: 47,
      quizSessionId: 'x',
    })
    expect(store.results).toHaveLength(1)
    expect(store.quizSessionId).toBe('s')
  })
})
