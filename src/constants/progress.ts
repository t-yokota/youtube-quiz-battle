// 途中経過の保存・復帰に関する定数

/** localStorage のキー接頭辞。クイズごとに `yqb-progress:{quizId}` へ1件だけ保存する */
export const LOCALSTORAGE_KEY_PROGRESS_PREFIX = 'yqb-progress:'

/** 保存形式の版。互換性のない変更をしたら上げ、旧形式の記録を無効にする */
export const PROGRESS_FORMAT_VERSION = 1

/**
 * 復帰時に、最後に確定した問題の終了時刻から巻き戻す秒数
 * 次の問題の開始時刻と同時に再生を始めると開始判定を通過できないため、少し手前から再生する
 */
export const RESUME_LEAD_SEC = 1
