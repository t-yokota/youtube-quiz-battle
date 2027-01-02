<script setup lang="ts" generic="T extends string">
// 設定画面のドロップダウン。OS標準の選択メニューを使わず、テーマのトークンで描画する。
// フォーカスは常にボタンに置き、候補の移動は aria-activedescendant で伝える。
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'

const props = defineProps<{
  id: string
  label: string
  modelValue: T
  options: readonly { value: T; label: string }[]
}>()
const emit = defineEmits<{ 'update:modelValue': [value: T] }>()

const isOpen = ref(false)
const activeIndex = ref(0)
const buttonRef = ref<HTMLButtonElement | null>(null)
const listRef = ref<HTMLElement | null>(null)
const selectedIndex = computed(() =>
  props.options.findIndex((option) => option.value === props.modelValue),
)
const optionId = (index: number) => `${props.id}-option-${index}`

// モーダル側のEsc処理（documentのcapture）より先に受け、メニューだけを閉じる
function handleEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopImmediatePropagation()
  close()
}

async function open() {
  if (isOpen.value) return
  activeIndex.value = Math.max(0, selectedIndex.value)
  isOpen.value = true
  // Safariはタップ・クリックでボタンへフォーカスしないため明示する
  buttonRef.value?.focus({ preventScroll: true })
  window.addEventListener('keydown', handleEscape, true)
  await nextTick()
  // 画面下端で開いたときも候補がすべて見えるようにする
  listRef.value?.scrollIntoView?.({ block: 'nearest' })
}
function close() {
  isOpen.value = false
  window.removeEventListener('keydown', handleEscape, true)
}
function toggle() {
  if (isOpen.value) close()
  else void open()
}
function select(index: number) {
  const option = props.options[index]
  close()
  if (option && option.value !== props.modelValue) emit('update:modelValue', option.value)
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Tab') return close()
  const last = props.options.length - 1
  const isConfirm = event.key === 'Enter' || event.key === ' '
  const destinations: Record<string, number> = {
    ArrowDown: Math.min(last, activeIndex.value + 1),
    ArrowUp: Math.max(0, activeIndex.value - 1),
    Home: 0,
    End: last,
  }
  const destination = destinations[event.key]
  if (!isConfirm && destination === undefined) return
  event.preventDefault()
  if (!isOpen.value) void open()
  else if (destination === undefined) select(activeIndex.value)
  else activeIndex.value = destination
}

onBeforeUnmount(close)
</script>

<template>
  <span class="settings-select">
    <button
      :id="id"
      ref="buttonRef"
      type="button"
      class="select-button"
      role="combobox"
      aria-haspopup="listbox"
      :aria-label="label"
      :aria-expanded="isOpen"
      :aria-controls="`${id}-list`"
      :aria-activedescendant="isOpen ? optionId(activeIndex) : undefined"
      @click="toggle"
      @keydown="handleKeydown"
      @blur="close"
    >
      {{ options[selectedIndex]?.label }}
      <span class="select-arrow" aria-hidden="true"></span>
    </button>
    <template v-if="isOpen">
      <!-- メニュー外のタップはメニューを閉じるだけにし、下の操作へ通さない -->
      <span class="select-backdrop" @mousedown.prevent @click="close"></span>
      <ul
        :id="`${id}-list`"
        ref="listRef"
        class="select-list"
        role="listbox"
        :aria-label="label"
        @mousedown.prevent
      >
        <li
          v-for="(option, index) in options"
          :id="optionId(index)"
          :key="option.value"
          class="select-option"
          :class="{ active: index === activeIndex }"
          role="option"
          :aria-selected="index === selectedIndex"
          @mouseenter="activeIndex = index"
          @click="select(index)"
        >
          {{ option.label }}
          <span class="select-check" aria-hidden="true"></span>
        </li>
      </ul>
    </template>
  </span>
</template>

<style scoped>
.settings-select {
  position: relative;
  font-size: var(--settings-font-unit);
  font-weight: 700;
  line-height: 1.4;
  white-space: nowrap;
}
.select-button {
  display: flex;
  align-items: center;
  gap: calc(0.625 * var(--settings-layout-unit));
  min-height: var(--settings-control-height);
  padding: 0 calc(0.875 * var(--settings-layout-unit)) 0 calc(0.75 * var(--settings-layout-unit));
  border: 1px solid var(--color-accent);
  border-radius: var(--settings-control-radius);
  background: var(--input-bg);
  color: var(--color-text-main);
  font: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.select-button:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}
.select-arrow {
  width: calc(0.4375 * var(--settings-layout-unit));
  height: calc(0.4375 * var(--settings-layout-unit));
  border: solid currentColor;
  border-width: 0 2px 2px 0;
  transform: translateY(-20%) rotate(45deg);
}
.select-button[aria-expanded='true'] .select-arrow {
  transform: translateY(20%) rotate(225deg);
}
.select-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1;
}
.select-list {
  position: absolute;
  top: calc(100% + 0.25 * var(--settings-layout-unit));
  right: 0;
  z-index: 2;
  min-width: 100%;
  margin: 0;
  padding: calc(0.25 * var(--settings-layout-unit));
  list-style: none;
  border: 1px solid var(--color-accent);
  border-radius: var(--settings-control-radius);
  background: var(--surface-panel);
  color: var(--color-text-main);
}
.select-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: calc(0.75 * var(--settings-layout-unit));
  min-height: var(--settings-control-height);
  padding: 0 calc(0.625 * var(--settings-layout-unit)) 0 calc(0.5 * var(--settings-layout-unit));
  border-radius: calc(0.5 * var(--settings-layout-unit));
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.select-option.active {
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
}
.select-option[aria-selected='true'] {
  color: var(--color-accent);
}
.select-check {
  width: calc(0.3125 * var(--settings-layout-unit));
  height: calc(0.625 * var(--settings-layout-unit));
  border: solid currentColor;
  border-width: 0 2px 2px 0;
  transform: translateY(-15%) rotate(45deg);
  visibility: hidden;
}
.select-option[aria-selected='true'] .select-check {
  visibility: visible;
}
</style>
