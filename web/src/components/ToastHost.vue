<script setup lang="ts">
import { toasts } from '../toast';
import Icon from './Icon.vue';

const iconOf = (kind: string) => (kind === 'err' ? 'x' : kind === 'ok' ? 'check' : 'info');
</script>

<template>
  <Teleport to="body">
    <div class="toasts" aria-live="polite">
      <TransitionGroup name="toast">
        <div v-for="t in toasts" :key="t.id" class="toast" :class="t.kind">
          <span class="ico"><Icon :name="iconOf(t.kind)" :size="12" /></span>
          <span class="tx">{{ t.text }}</span>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toasts {
  position: fixed;
  left: 50%;
  top: max(18px, env(safe-area-inset-top));
  transform: translateX(-50%);
  z-index: 2147483600;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  pointer-events: none;
  width: max-content;
  max-width: min(92vw, 520px);
}

.toast {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 16px 9px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.96);
  box-shadow: 0 16px 38px rgba(40, 75, 105, 0.22);
  -webkit-backdrop-filter: blur(14px);
  backdrop-filter: blur(14px);
  font-size: 11.5px;
  line-height: 1.5;
  color: #3f6076;
  max-width: 100%;
}

.toast .ico {
  width: 20px;
  height: 20px;
  flex: none;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: #5cc7a8;
}

.toast .tx {
  min-width: 0;
  word-break: break-word;
}

.toast.err {
  color: #8f3b4c;
  border-color: rgba(217, 83, 106, 0.28);
}

.toast.err .ico {
  background: #d9536a;
}

.toast.info .ico {
  background: #4e9be6;
}

.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
