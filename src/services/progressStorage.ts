// クイズの途中経過を localStorage へ保存・復元する
import type { QuestionResult, QuizData, QuizProgress } from '@/types'
import { LOCALSTORAGE_KEY_PROGRESS_PREFIX, PROGRESS_FORMAT_VERSION } from '@/constants/progress'
import { readStoredValue, removeStoredValue, writeStoredValue } from '@/utils/browserStorage'
import { logger } from '@/utils/logger'

interface StoredProgress extends QuizProgress {
  version: number
  fingerprint: string
}

const storageKey = (quizId: string) => `${LOCALSTORAGE_KEY_PROGRESS_PREFIX}${quizId}`

/** 結果と再開位置の意味が変わる項目（動画・時刻・正解）だけを照合する。設定の変更では無効にしない */
function createFingerprint({ videoId, questions }: QuizData): string {
  const source = JSON.stringify([
    videoId,
    questions.map((q) => [q.startTime, q.revealTime, q.endTime, q.answers]),
  ])
  // FNV-1a（32bit）。改ざん防止ではなく、データ更新の検出に使う
  let hash = 0x811c9dc5
  for (let i = 0; i < source.length; i++) {
    hash = Math.imul(hash ^ source.charCodeAt(i), 0x01000193)
  }
  return (hash >>> 0).toString(16)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isQuestionResult(value: unknown, totalQuestions: number): value is QuestionResult {
  return (
    isRecord(value) &&
    Number.isInteger(value.questionNumber) &&
    (value.questionNumber as number) >= 1 &&
    (value.questionNumber as number) <= totalQuestions &&
    typeof value.isCorrect === 'boolean' &&
    typeof value.correctAnswer === 'string' &&
    typeof value.skipped === 'boolean' &&
    Array.isArray(value.userAnswers) &&
    value.userAnswers.every((answer) => typeof answer === 'string') &&
    Array.isArray(value.timesUntilPress) &&
    value.timesUntilPress.every((time) => Number.isFinite(time)) &&
    Array.isArray(value.submissionTypes) &&
    value.submissionTypes.every((type) => type === 'manual' || type === 'timeout')
  )
}

function parseProgress(raw: string, quizData: QuizData): QuizProgress | null {
  let stored: unknown
  try {
    stored = JSON.parse(raw)
  } catch {
    return null
  }
  if (
    !isRecord(stored) ||
    stored.version !== PROGRESS_FORMAT_VERSION ||
    stored.fingerprint !== createFingerprint(quizData) ||
    typeof stored.quizSessionId !== 'string' ||
    !Array.isArray(stored.results) ||
    typeof stored.videoTime !== 'number' ||
    !Number.isFinite(stored.videoTime) ||
    stored.videoTime < 0
  )
    return null

  const results: unknown[] = stored.results
  const total = quizData.questions.length
  if (!results.every((result): result is QuestionResult => isQuestionResult(result, total)))
    return null
  if (new Set(results.map((r) => r.questionNumber)).size !== results.length) return null
  return { results, videoTime: stored.videoTime, quizSessionId: stored.quizSessionId }
}

/** 有効な途中経過を返す。壊れた記録・古い記録は消して null を返す */
export function loadProgress(quizId: string, quizData: QuizData): QuizProgress | null {
  const raw = readStoredValue(storageKey(quizId))
  if (raw === null) return null
  const progress = parseProgress(raw, quizData)
  if (!progress) {
    logger.warn('[ProgressStorage] Discarded invalid or outdated progress:', quizId)
    clearProgress(quizId)
  }
  return progress
}

export function saveProgress(quizId: string, quizData: QuizData, progress: QuizProgress): void {
  const stored: StoredProgress = {
    version: PROGRESS_FORMAT_VERSION,
    fingerprint: createFingerprint(quizData),
    ...progress,
  }
  writeStoredValue(storageKey(quizId), JSON.stringify(stored))
}

export function clearProgress(quizId: string): void {
  removeStoredValue(storageKey(quizId))
}
