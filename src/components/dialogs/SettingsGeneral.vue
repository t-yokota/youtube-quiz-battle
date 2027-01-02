<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/gameStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { BUTTON_MODE_OPTIONS, BUTTON_MODEL_OPTIONS } from '@/constants/button'
import SettingsSelect from './SettingsSelect.vue'
defineProps<{ volumeLevel: number }>()
const emit = defineEmits<{ updateVolume: [level: number]; openThemeSwitcher: [] }>()
const gameStore = useGameStore()
const settingsStore = useSettingsStore()
function handleVolumeChange(level: number) {
  emit('updateVolume', level)
}
// シーク許可の実効値（ユーザー上書き > クイズデータの設定。Task 19-3）
const isSeekAllowed = computed(
  () =>
    !(settingsStore.disableSeekbarOverride ?? gameStore.quizData?.settings.disableSeekbar ?? true),
)

// トグル操作でユーザー上書きを設定（許可 = disableSeekbar false）
const handleSeekToggle = () => {
  settingsStore.setDisableSeekbarOverride(isSeekAllowed.value)
}

const handleButtonCheckToggle = () => {
  settingsStore.setButtonCheckEnabled(!gameStore.isButtonCheckEnabled)
}
</script>
<template>
  <!-- Audio Settings -->
  <section class="settings-section">
    <div class="setting-row">
      <div class="setting-copy">
        <span class="setting-label">効果音の音量</span>
        <p class="seek-description">早押しと正誤判定の音</p>
      </div>
      <div class="volume-slider">
        <!-- Volume Icon SVG -->
        <svg
          :class="['volume-icon', { muted: volumeLevel === 0 }]"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <!-- Speaker Base -->
          <path
            d="M11 5L6 9H2v6h4l5 4V5z"
            fill="currentColor"
            stroke="currentColor"
            stroke-width="1"
            stroke-linejoin="round"
          />

          <!-- Mute X (volumeLevel === 0) -->
          <path
            v-if="volumeLevel === 0"
            class="mute-x"
            d="M23 9l-6 6m0-6l6 6"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />

          <!-- Sound Wave 1 (volumeLevel >= 1) -->
          <path
            v-if="volumeLevel >= 1"
            d="M14 10a3 3 0 010 4"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />

          <!-- Sound Wave 2 (volumeLevel >= 2) -->
          <path
            v-if="volumeLevel >= 2"
            d="M16 8a6 6 0 010 8"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />

          <!-- Sound Wave 3 (volumeLevel >= 3) -->
          <path
            v-if="volumeLevel >= 3"
            d="M18 6a9 9 0 010 12"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />

          <!-- Sound Wave 4 (volumeLevel === 4) -->
          <path
            v-if="volumeLevel === 4"
            d="M20 4a12 12 0 010 16"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>

        <input
          type="range"
          aria-label="効果音の音量"
          min="0"
          max="4"
          :value="volumeLevel"
          :style="{
            background: `linear-gradient(to right, var(--color-accent) 0%, var(--color-accent) ${(volumeLevel / 4) * 100}%, var(--slider-track) ${(volumeLevel / 4) * 100}%, var(--slider-track) 100%)`,
          }"
          class="slider"
          @input="handleVolumeChange(($event.target as HTMLInputElement).valueAsNumber)"
        />
      </div>
    </div>
  </section>

  <!-- Seek Settings -->
  <section class="settings-section">
    <div class="setting-row">
      <div class="setting-copy">
        <span class="setting-label">シークバーの操作を許可する</span>
        <p class="seek-description">飛ばした問題はスキップ扱いになります</p>
      </div>
      <button
        type="button"
        class="ui-switch"
        role="switch"
        :aria-checked="isSeekAllowed"
        aria-label="シークバーの操作を許可する"
        @click="handleSeekToggle"
      >
        <span class="ui-switch-track" :class="{ on: isSeekAllowed }">
          <span class="ui-switch-knob"></span>
        </span>
      </button>
    </div>
  </section>

  <!-- Button Check Settings -->
  <section class="settings-section">
    <div class="setting-row">
      <div class="setting-copy">
        <span class="setting-label">ボタンチェック演出を行う</span>
        <p class="seek-description">動画再生の前に演出を行います</p>
      </div>
      <button
        type="button"
        class="ui-switch"
        role="switch"
        :aria-checked="gameStore.isButtonCheckEnabled"
        aria-label="ボタンチェック演出を行う"
        @click="handleButtonCheckToggle"
      >
        <span class="ui-switch-track" :class="{ on: gameStore.isButtonCheckEnabled }">
          <span class="ui-switch-knob"></span>
        </span>
      </button>
    </div>
  </section>

  <section class="settings-section">
    <div class="setting-row">
      <div class="setting-copy">
        <label for="button-mode" class="setting-label">ボタンの表示方式</label>
        <p class="seek-description">早押しボタンの見た目</p>
      </div>
      <SettingsSelect
        id="button-mode"
        label="ボタンの表示方式"
        :model-value="settingsStore.button.renderMode"
        :options="BUTTON_MODE_OPTIONS"
        @update:model-value="settingsStore.setButtonMode"
      />
    </div>
    <div v-if="settingsStore.button.renderMode === '3d'" class="setting-row button-model-row">
      <label for="button-model" class="setting-label">ボタンタイプ</label>
      <SettingsSelect
        id="button-model"
        label="ボタンタイプ"
        :model-value="settingsStore.button.modelId"
        :options="BUTTON_MODEL_OPTIONS"
        @update:model-value="settingsStore.setButtonModel"
      />
    </div>
  </section>

  <!-- UI Theme -->
  <section class="settings-section">
    <div class="setting-row">
      <div class="setting-copy">
        <span class="setting-label">UIテーマ</span>
        <p class="seek-description">アプリ全体の見た目</p>
      </div>
      <button type="button" class="theme-button" @click="emit('openThemeSwitcher')">えらぶ</button>
    </div>
  </section>
</template>
