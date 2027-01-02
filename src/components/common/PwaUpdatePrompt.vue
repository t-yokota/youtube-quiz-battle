<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRegisterSW } from 'virtual:pwa-register/vue'
import { useModalLayer } from '@/composables/useModalLayer'
import { PWA_UPDATE_TIMEOUT_MS } from '@/constants/timing'

const props = defineProps<{
  /** プレイ中など、画面を暗くして操作を止められない間は通知を保留する */
  deferred?: boolean
}>()
const emit = defineEmits<{ 'visibility-change': [visible: boolean] }>()

const { needRefresh, updateServiceWorker } = useRegisterSW()
const isUpdating = ref(false)
const updateFailed = ref(false)
let updateTimer: number | undefined

const isVisible = computed(() => isUpdating.value || (needRefresh.value && !props.deferred))
watch(isVisible, (visible) => emit('visibility-change', visible), { immediate: true })

const layerRef = ref<HTMLElement | null>(null)
useModalLayer(layerRef, () => isVisible.value, {
  label: '更新のお知らせ',
  priority: 2400,
  close: dismiss,
  focusContainer: true,
})

function dismiss() {
  if (isUpdating.value) return
  needRefresh.value = false
  updateFailed.value = false
}

function failUpdate() {
  window.clearTimeout(updateTimer)
  updateFailed.value = true
  isUpdating.value = false
}

async function applyUpdate() {
  if (isUpdating.value) return

  isUpdating.value = true
  updateFailed.value = false
  // 再読み込みが起きないまま、暗い画面で操作できなくなるのを防ぐ
  updateTimer = window.setTimeout(failUpdate, PWA_UPDATE_TIMEOUT_MS)
  try {
    // このPromiseは更新要求の送信で完了し、再読み込み完了を待つものではない。
    // 成功時は更新中表示を維持し、タップへの応答が一瞬で元に戻るのを防ぐ。
    await updateServiceWorker(true)
  } catch {
    failUpdate()
  }
}

onBeforeUnmount(() => window.clearTimeout(updateTimer))
</script>

<template>
  <Teleport to="body">
    <Transition name="pwa-update">
      <div v-if="isVisible" ref="layerRef" class="pwa-update-layer">
        <aside
          class="pwa-update-prompt"
          :class="{ 'pwa-update-toast': isUpdating }"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <p class="pwa-update-message">
            {{
              isUpdating
                ? '更新しています…'
                : updateFailed
                  ? '更新できませんでした\nもう一度お試しください'
                  : '新しいバージョンがあります'
            }}
          </p>
          <div v-if="!isUpdating" class="pwa-update-actions">
            <button type="button" class="pwa-update-dismiss" @click="dismiss">あとで</button>
            <button
              type="button"
              class="pwa-update-action"
              :disabled="isUpdating"
              @click="applyUpdate"
            >
              {{ isUpdating ? '更新中…' : '更新' }}
            </button>
          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.pwa-update-layer {
  position: fixed;
  inset: 0;
  z-index: 2400;
  background: var(--overlay-bg);
  outline: none;
}

.pwa-update-prompt {
  position: absolute;
  left: max(1rem, env(safe-area-inset-left));
  right: max(1rem, env(safe-area-inset-right));
  bottom: max(1rem, env(safe-area-inset-bottom));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.625rem 0.625rem 0.625rem 0.875rem;
  border: var(--panel-border);
  border-radius: 0.75rem;
  background: var(--surface-panel);
  box-shadow: var(--modal-shadow);
  color: var(--color-text-main);
}

.pwa-update-message {
  margin: 0;
  font-size: calc(0.8125 * var(--ui-font-unit));
  font-weight: 700;
  line-height: 1.4;
  white-space: pre-line;
}

.pwa-update-toast {
  width: fit-content;
  max-width: calc(100% - 2rem - env(safe-area-inset-left) - env(safe-area-inset-right));
  margin-inline: auto;
  justify-content: center;
  padding: 0.75rem 1.25rem;
  border: 0;
  border-radius: 999px;
  background: #262626;
  color: #fff;
  box-shadow: var(--toast-shadow, none);
  text-align: center;
}

.pwa-update-toast .pwa-update-message {
  font-weight: 500;
}

.pwa-update-actions {
  display: flex;
  flex: 0 0 auto;
  gap: 0.375rem;
}

.pwa-update-dismiss,
.pwa-update-action {
  position: relative;
  min-height: 36px;
  padding: 0.375rem 0.75rem;
  border-radius: 0.5rem;
  font: inherit;
  font-size: calc(0.75 * var(--ui-font-unit));
  font-weight: 700;
  cursor: pointer;
}

/* 見た目は低く抑え、押せる範囲だけ上下に広げて44pxを確保する（borderの内側が基準） */
.pwa-update-dismiss::after,
.pwa-update-action::after {
  position: absolute;
  inset: -5px 0;
  content: '';
}

.pwa-update-dismiss {
  border: 1px solid var(--color-line);
  background: transparent;
  color: var(--color-text-sub);
}

.pwa-update-action {
  border: 1px solid transparent;
  background: var(--btn-primary-bg);
  color: var(--btn-primary-text);
  box-shadow: var(--btn-primary-shadow);
}

.pwa-update-action:disabled {
  cursor: wait;
  opacity: 0.7;
}

.pwa-update-enter-active,
.pwa-update-leave-active {
  transition: opacity var(--duration-base);
}

.pwa-update-enter-active .pwa-update-prompt,
.pwa-update-leave-active .pwa-update-prompt {
  transition: transform var(--duration-base);
}

.pwa-update-enter-from,
.pwa-update-leave-to {
  opacity: 0;
}

.pwa-update-enter-from .pwa-update-prompt,
.pwa-update-leave-to .pwa-update-prompt {
  transform: translateY(0.75rem);
}

@media (max-width: 340px) {
  .pwa-update-prompt {
    align-items: stretch;
    flex-direction: column;
    gap: 0.375rem;
    padding-block: 0.75rem 0.625rem;
  }

  .pwa-update-actions {
    justify-content: flex-end;
  }
}
</style>
