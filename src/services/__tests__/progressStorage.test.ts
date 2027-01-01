import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearProgress, loadProgress, saveProgress } from '../progressStorage'
import { quizFixture } from '@/__tests__/helpers/gameFixture'
import type { QuizProgress } from '@/types'

const KEY = 'yqb-progress:sample'
const progress: QuizProgress = {
  quizSessionId: 'session',
  videoTime: 27.5,
  results: [
    {
      questionNumber: 1,
      isCorrect: true,
      correctAnswer: '東京',
      userAnswers: ['とうきょう', '東京'],
      skipped: false,
      timesUntilPress: [1, 2.5],
      submissionTypes: ['timeout', 'manual'],
    },
  ],
}

describe('progressStorage', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('クイズごとに保存・復元・削除する', () => {
    saveProgress('sample', quizFixture(), progress)
    expect(loadProgress('sample', quizFixture())).toEqual(progress)
    expect(loadProgress('other', quizFixture())).toBeNull()
    clearProgress('sample')
    expect(loadProgress('sample', quizFixture())).toBeNull()
  })

  it('1問も確定していなくても再生位置を保存・復元する', () => {
    const early = { ...progress, results: [], videoTime: 4.5 }
    saveProgress('sample', quizFixture(), early)
    expect(loadProgress('sample', quizFixture())).toEqual(early)
  })

  it('設定だけの変更では記録を保ち、問題データが変わると破棄する', () => {
    saveProgress('sample', quizFixture(), progress)
    expect(loadProgress('sample', quizFixture({ maxAttempts: 1 }))).toEqual(progress)
    const changed = quizFixture()
    changed.questions[1].startTime += 1
    expect(loadProgress('sample', changed)).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it.each<[string, (stored: Record<string, unknown>) => unknown]>([
    ['版が違う', (s) => ({ ...s, version: 0 })],
    ['再生位置がない', (s) => ({ ...s, videoTime: undefined })],
    ['再生位置が負', (s) => ({ ...s, videoTime: -1 })],
    [
      '問題番号が範囲外',
      (s) => ({ ...s, results: [{ ...progress.results[0], questionNumber: 4 }] }),
    ],
    ['問題番号が重複', (s) => ({ ...s, results: [progress.results[0], progress.results[0]] })],
    ['結果の型が違う', (s) => ({ ...s, results: [{ ...progress.results[0], userAnswers: [1] }] })],
    ['オブジェクトでない', () => null],
  ])('%s記録は破棄する', (_name, change) => {
    saveProgress('sample', quizFixture(), progress)
    localStorage.setItem(KEY, JSON.stringify(change(JSON.parse(localStorage.getItem(KEY)!))))
    expect(loadProgress('sample', quizFixture())).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('JSONとして壊れた記録は破棄する', () => {
    localStorage.setItem(KEY, '{')
    expect(loadProgress('sample', quizFixture())).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('保存領域が使えなくても例外を投げない', () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('blocked')
      })
    }
    expect(() => saveProgress('sample', quizFixture(), progress)).not.toThrow()
    expect(loadProgress('sample', quizFixture())).toBeNull()
    expect(() => clearProgress('sample')).not.toThrow()
  })
})
