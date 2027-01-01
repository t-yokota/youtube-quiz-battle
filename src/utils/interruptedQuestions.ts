import type { QuizProgress, QuizQuestion } from '@/types'
import { TIME_EPSILON_SEC } from '@/constants/timing'

/**
 * 再開位置で既に始まっていて、結果が確定していない問題を返す。
 * 「続きから」では途中から解答させず、スキップとして記録する
 */
export function findInterruptedQuestions(
  questions: readonly QuizQuestion[],
  { results, videoTime }: QuizProgress,
): QuizQuestion[] {
  const settled = new Set(results.map((r) => r.questionNumber - 1))
  return questions.filter(
    (q) => q.startTime <= videoTime + TIME_EPSILON_SEC && !settled.has(q.index),
  )
}
