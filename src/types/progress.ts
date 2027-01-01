import type { QuestionResult } from './result'

// 途中経過（スコアは結果から求める）
export interface QuizProgress {
  results: QuestionResult[]
  videoTime: number // 最後に確認した動画の再生位置（秒）。「続きから」の再開位置
  quizSessionId: string // Analytics のセッションを復帰後も継続するためのID
}
