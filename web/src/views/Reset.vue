<script setup lang="ts">
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import { api, ApiError } from '../api';

const route = useRoute();
const token = String(route.query.token ?? '');

const password = ref('');
const confirm = ref('');
const busy = ref(false);
const done = ref(false);
const error = ref('');

function validate(): string {
  if (!token) return '链接无效，请重新申请重置邮件';
  if (password.value.length < 8) return '密码至少 8 位';
  if (!/[A-Za-z]/.test(password.value) || !/\d/.test(password.value)) {
    return '密码要同时包含字母和数字';
  }
  if (!confirm.value) return '请再次输入密码';
  if (password.value !== confirm.value) return '两次输入的密码不一致';
  return '';
}

async function submit() {
  if (busy.value) return;
  error.value = '';

  const formatError = validate();
  if (formatError) {
    error.value = formatError;
    return;
  }

  busy.value = true;
  try {
    await api.post('/auth/reset', { token, password: password.value });
    done.value = true;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '网络出了点问题，稍后再试';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="page">
    <router-link to="/login" class="back">← 返回登录</router-link>

    <div class="card box">
      <template v-if="!done">
        <h1>设置新密码</h1>
        <p class="sub">重置后，其他设备上的登录会全部失效，需要用新密码重新登录。</p>

        <form @submit.prevent="submit">
          <input
            v-model="password"
            class="field"
            type="password"
            placeholder="新密码（至少 8 位，含字母和数字）"
            autocomplete="new-password"
          />
          <p class="tip">密码至少 8 位，且要同时包含字母和数字</p>
          <input
            v-model="confirm"
            class="field"
            type="password"
            placeholder="再次输入新密码"
            autocomplete="new-password"
          />

          <p v-if="error" class="err">{{ error }}</p>

          <button class="pill primary submit" :disabled="busy" type="submit">
            {{ busy ? '提交中…' : '确认重置' }}
          </button>
        </form>
      </template>

      <template v-else>
        <div class="ok-icon">✓</div>
        <p class="ok-text">密码已重置，所有设备都已退出。<br />请用新密码重新登录。</p>
        <router-link to="/login" class="pill primary submit">去登录</router-link>
      </template>
    </div>
  </div>
</template>

<style scoped>
.page {
  min-height: 70vh;
  display: grid;
  place-items: center;
  padding: 40px 18px;
}

.back {
  position: fixed;
  left: 28px;
  top: 24px;
  font-size: 12px;
  color: #6d8398;
}

.box {
  width: 100%;
  max-width: 380px;
  padding: 32px 30px 26px;
  text-align: center;
}

h1 {
  font-size: 21px;
  letter-spacing: -0.3px;
}

.sub {
  margin: 8px 0 20px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--muted);
}

form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tip {
  margin: -4px 0 2px;
  padding-left: 4px;
  font-size: 10px;
  color: var(--faint);
  text-align: left;
}

.err {
  font-size: 11.5px;
  color: #d9536a;
  text-align: left;
  padding-left: 4px;
}

.submit {
  height: 44px;
  margin-top: 6px;
  font-size: 13px;
}

.ok-icon {
  width: 52px;
  height: 52px;
  margin: 6px auto 14px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 24px;
  color: #fff;
  background: linear-gradient(135deg, #5acbe9, #4c9fe4);
}

.ok-text {
  font-size: 12.5px;
  line-height: 1.9;
  color: var(--muted);
  margin-bottom: 18px;
}
</style>
