import type { QuestionResult } from './result'

// 途中経過（確定済みの結果だけを持つ。スコアと再開位置は結果から求める）
export interface QuizProgress {
  results: QuestionResult[]
  quizSessionId: string // Analytics のセッションを復帰後も継続するためのID
}
