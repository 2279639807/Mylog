<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, ApiError } from '../api';

const email = ref('');
const captcha = ref<{ id: string; svg: string } | null>(null);
const captchaCode = ref('');
const captchaLoading = ref(false);
const busy = ref(false);
const done = ref(false);
const error = ref('');

async function loadCaptcha() {
  captchaLoading.value = true;
  try {
    captcha.value = await api.get<{ id: string; svg: string }>('/auth/captcha');
    captchaCode.value = '';
  } catch {
    captcha.value = null;
  } finally {
    captchaLoading.value = false;
  }
}

async function submit() {
  if (busy.value) return;
  error.value = '';

  if (!email.value.trim()) {
    error.value = '请填写邮箱';
    return;
  }
  if (!captcha.value) {
    error.value = '验证码还没加载出来，点一下图片重试';
    return;
  }
  if (!captchaCode.value.trim()) {
    error.value = '请输入图片里的验证码';
    return;
  }

  busy.value = true;
  try {
    await api.post('/auth/forgot', {
      email: email.value.trim(),
      captchaId: captcha.value.id,
      captchaCode: captchaCode.value.trim(),
    });
    done.value = true;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '网络出了点问题，稍后再试';
    await loadCaptcha();
  } finally {
    busy.value = false;
  }
}

onMounted(() => void loadCaptcha());
</script>

<template>
  <div class="page">
    <router-link to="/login" class="back">← 返回登录</router-link>

    <div class="card box">
      <h1>重置密码</h1>

      <template v-if="!done">
        <p class="sub">输入注册时绑定的邮箱，我们会发一封重置邮件给你。</p>

        <form @submit.prevent="submit">
          <input
            v-model="email"
            class="field"
            type="email"
            placeholder="绑定的邮箱"
            autocomplete="email"
          />

          <div class="cap-row">
            <div
              class="cap-img"
              :class="{ empty: !captcha }"
              title="点击换一张"
              @click="loadCaptcha"
              v-html="captcha?.svg ?? ''"
            />
            <input
              v-model="captchaCode"
              class="field"
              placeholder="验证码"
              maxlength="6"
              autocomplete="off"
            />
          </div>
          <p class="cap-tip">{{ captchaLoading ? '验证码加载中…' : '看不清？点图片换一张' }}</p>

          <p v-if="error" class="err">{{ error }}</p>

          <button class="pill primary submit" :disabled="busy" type="submit">
            {{ busy ? '发送中…' : '发送重置邮件' }}
          </button>
        </form>
      </template>

      <template v-else>
        <div class="ok-icon">✓</div>
        <p class="ok-text">
          如果这个邮箱已经绑定账号，重置邮件已经发出。<br />
          没收到的话，检查一下垃圾箱，或者换一个邮箱再试。
        </p>
        <router-link to="/login" class="pill primary submit">返回登录</router-link>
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

.cap-row {
  display: flex;
  gap: 10px;
}

.cap-img {
  width: 124px;
  height: 44px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 12px;
  background: #f2f8ff;
  border: 1px solid rgba(255, 255, 255, 0.9);
  cursor: pointer;
}

.cap-img :deep(svg) {
  width: 120px;
  height: 40px;
  display: block;
}

.cap-img.empty {
  background: repeating-linear-gradient(45deg, #eef6ff, #eef6ff 6px, #e6f0fb 6px, #e6f0fb 12px);
}

.cap-tip {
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
