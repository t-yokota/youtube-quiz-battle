// 途中経過の保存・復帰に関する定数

/** localStorage のキー接頭辞。クイズごとに `yqb-progress:{quizId}` へ1件だけ保存する */
export const LOCALSTORAGE_KEY_PROGRESS_PREFIX = 'yqb-progress:'

/** 保存形式の版。互換性のない変更をしたら上げ、旧形式の記録を無効にする */
export const PROGRESS_FORMAT_VERSION = 2

/** 再生位置を保存する間隔（ミリ秒）。突然閉じられても、この間隔以内の位置から再開できる */
export const PROGRESS_SAVE_INTERVAL_MS = 1000
