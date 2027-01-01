<script setup lang="ts">
import { computed, ref } from 'vue'
import { useModalLayer } from '@/composables/useModalLayer'
import type { QuizProgress } from '@/types'
// StartDialog コンポーネント
// ページの読み込み後に表示する開始窓。途中経過があれば「続きから」の窓に切り替わる

interface Props {
  isOpen: boolean
  progress: QuizProgress | null
  /** 「続きから」でスキップになる、途中だった問題の番号 */
  interruptedQuestionNumber: number | null
  totalQuestions: number
}

const props = defineProps<Props>()

// 各操作は iOS の再生許可を得るため、クリックの同期処理内で親へ伝える
const emit = defineEmits<{
  start: []
  resume: []
  restart: []
}>()

const overlayRef = ref<HTMLElement | null>(null)
useModalLayer(overlayRef, () => props.isOpen, {
  label: () => (props.progress ? '前回の続きがあります' : 'クイズを開始'),
  priority: 1500,
  focusContainer: true,
  // 下部の更新通知は、窓を閉じなくても選べるようにする
  companionSelector: '.pwa-update-prompt',
})

const completedCount = computed(() => props.progress?.results.length ?? 0)
const correctCount = computed(() => props.progress?.results.filter((r) => r.isCorrect).length ?? 0)
const progressWidth = computed(() =>
  props.totalQuestions > 0 ? `${(completedCount.value / props.totalQuestions) * 100}%` : '0%',
)
</script>

<template>
  <Teleport to="body">
    <Transition name="dialog-fade">
      <div v-if="isOpen" ref="overlayRef" class="dialog-overlay start-dialog">
        <div class="dialog-container">
          <template v-if="progress">
            <h2 class="resume-title">前回の続きがあります</h2>
            <div class="resume-progress">
              <div class="resume-counts">
                <span
                  ><strong class="completed-count">{{ completedCount }}</strong> /
                  {{ totalQuestions }}問 終了</span
                >
                <span
                  >正解 <strong>{{ correctCount }}</strong
                  >問</span
                >
              </div>
              <div class="progress-track" aria-hidden="true">
                <div class="progress-fill" :style="{ width: progressWidth }"></div>
              </div>
            </div>
            <p v-if="interruptedQuestionNumber !== null" class="skip-note">
              途中だった第{{ interruptedQuestionNumber }}問はスキップとなり<template
                v-if="interruptedQuestionNumber < totalQuestions"
                >、<br />次の問題から解答できます</template
              ><template v-else>ます</template>
            </p>
            <div class="button-group">
              <button type="button" class="primary-button" @click="emit('resume')">続きから</button>
              <button type="button" class="restart-button" @click="emit('restart')">
                最初から
              </button>
              <p class="note">最初からを選ぶと、前回の記録は消えます</p>
            </div>
          </template>

          <template v-else>
            <h2 class="start-title">YOUTUBE <em>QUIZ BATTLE</em></h2>
            <span class="start-concept" aria-hidden="true"></span>
            <p class="note">クイズ動画を視聴しながら<br />早押しで勝負に参加することができます</p>
            <div class="button-group">
              <button type="button" class="primary-button" @click="emit('start')">はじめる</button>
            </div>
          </template>

          <div class="sound-note">
            <svg
              class="sound-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" />
              <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
              <path d="M18 6.3a8 8 0 0 1 0 11.4" />
            </svg>
            <p>動画や早押しボタンの音が鳴ります</p>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.dialog-overlay {
  position: fixed;
  inset: 0;
  z-index: 1500;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background-color: var(--overlay-bg);
  backdrop-filter: blur(2px);
  outline: none;
}

.dialog-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  /* 文字サイズの下限が効く小さい画面でも、説明文を2行に収める幅を確保する */
  width: min(100%, max(17.5rem, calc(17.5 * var(--ui-font-unit))));
  max-height: 100%;
  overflow-y: auto;
  padding: 1.625rem 1.375rem 1.375rem;
  text-align: center;
  color: var(--color-text-main);
  background-color: var(--surface-panel);
  border: var(--panel-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--modal-shadow);
}

.start-title,
.resume-title {
  margin: 0;
  font-size: calc(1.0625 * var(--ui-font-unit));
  line-height: 1.5;
}

.start-title {
  font-weight: 800;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.start-title em {
  font-style: normal;
  color: var(--color-accent);
}

.resume-title {
  font-weight: 700;
}

/* コンセプト画像: 白下地の上にアクセント色の線画を重ねる */
.start-concept {
  position: relative;
  display: block;
  flex: none;
  width: min(78%, calc(var(--ui-viewport-height) * 0.34));
  aspect-ratio: 1;
}

.start-concept::before {
  position: absolute;
  inset: 0;
  content: '';
  background-color: #fff;
  -webkit-mask: url('/assets/images/quiz-battle-concept-fill-white.svg') center / contain no-repeat;
  mask: url('/assets/images/quiz-battle-concept-fill-white.svg') center / contain no-repeat;
}

.start-concept::after {
  position: absolute;
  inset: 0;
  content: '';
  background-color: var(--color-accent);
  -webkit-mask: url('/assets/images/quiz-battle-concept-line.svg') center / contain no-repeat;
  mask: url('/assets/images/quiz-battle-concept-line.svg') center / contain no-repeat;
}

.note {
  margin: 0;
  font-size: calc(0.75 * var(--ui-font-unit));
  line-height: 1.6;
  color: var(--color-text-dim);
}

.skip-note {
  margin: 0;
  font-size: calc(0.8125 * var(--ui-font-unit));
  font-weight: 700;
  line-height: 1.6;
}

.resume-progress {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  width: 100%;
}

.resume-counts {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: calc(0.8125 * var(--ui-font-unit));
  line-height: 1.5;
}

.resume-counts strong {
  font-weight: 800;
}

.resume-counts .completed-count {
  font-size: calc(1.375 * var(--ui-font-unit));
  color: var(--color-accent);
}

.progress-track {
  height: 0.5rem;
  overflow: hidden;
  border-radius: 0.25rem;
  background-color: var(--timer-track);
}

.progress-fill {
  height: 100%;
  border-radius: inherit;
  background-color: var(--color-accent);
}

.button-group {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: 100%;
  margin-top: 0.25rem;
}

.primary-button,
.restart-button {
  width: 100%;
  min-height: max(44px, 2.75rem);
  border: none;
  border-radius: var(--radius-md);
  font-size: calc(0.9375 * var(--ui-font-unit));
  font-weight: 700;
  cursor: pointer;
}

.primary-button {
  color: var(--btn-primary-text);
  background-color: var(--btn-primary-bg);
  box-shadow: var(--btn-primary-shadow);
  transition: background-color var(--duration-fast);
}

.primary-button:hover {
  background-color: var(--btn-primary-bg-hover);
}

.restart-button {
  color: var(--btn-muted-text);
  background-color: var(--btn-muted-bg);
}

.sound-note {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  font-size: calc(0.75 * var(--ui-font-unit));
  font-weight: 700;
  line-height: 1.5;
  color: var(--color-accent);
}

.sound-note p {
  margin: 0;
}

.sound-icon {
  flex: none;
  width: 1.5em;
  height: 1.5em;
}

.dialog-fade-enter-active,
.dialog-fade-leave-active {
  transition: opacity 0.3s;
}

.dialog-fade-enter-from,
.dialog-fade-leave-to {
  opacity: 0;
}
</style>
