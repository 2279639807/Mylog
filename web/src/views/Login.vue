<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuth } from '../stores/auth';
import { api, ApiError } from '../api';
import SiteLogo from '../components/SiteLogo.vue';

const auth = useAuth();
const route = useRoute();
const router = useRouter();

const tab = ref<'login' | 'register'>((route.query.tab as string) === 'register' ? 'register' : 'login');
const username = ref('');
const password = ref('');
const confirm = ref('');
const displayName = ref('');
const error = ref('');
const busy = ref(false);

const captcha = ref<{ id: string; svg: string } | null>(null);
const captchaCode = ref('');
const captchaLoading = ref(false);

const PHONE_RE = /^1[3-9]\d{9}$/;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** 注册：用户名 = 11 位手机号或邮箱，密码要 8 位以上且字母数字都有；登录只管填没填 */
function validate(): string {
  const u = username.value.trim();
  if (!u) return tab.value === 'register' ? '请填写手机号或邮箱' : '请填写用户名';
  if (!password.value) return '请填写密码';

  if (tab.value === 'login') return '';

  if (!PHONE_RE.test(u) && !EMAIL_RE.test(u)) {
    return '用户名需为 11 位手机号或邮箱地址';
  }
  if (password.value.length < 8) return '密码至少 8 位';
  if (!/[A-Za-z]/.test(password.value) || !/\d/.test(password.value)) {
    return '密码要同时包含字母和数字';
  }
  if (!confirm.value) return '请再次输入密码';
  if (password.value !== confirm.value) return '两次输入的密码不一致';
  return '';
}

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

async function logout() {
  await auth.logout();
}

/** 登录/注册切换：保留用户名，只清密码、验证码和报错，并换一张验证码 */
function switchTab(next: 'login' | 'register') {
  if (tab.value === next) return;
  tab.value = next;
  password.value = '';
  confirm.value = '';
  captchaCode.value = '';
  error.value = '';
  void loadCaptcha();
}

async function submit() {
  if (busy.value) return;
  error.value = '';

  const formatError = validate();
  if (formatError) {
    error.value = formatError;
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
    const cap = { id: captcha.value.id, code: captchaCode.value.trim() };
    if (tab.value === 'login') {
      await auth.login(username.value.trim(), password.value, cap);
    } else {
      await auth.register(
        username.value.trim(),
        password.value,
        displayName.value.trim() || undefined,
        cap
      );
    }
    const next = (route.query.next as string) || '/dashboard';
    router.replace(next);
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '网络出了点问题，稍后再试';
    // 验证码是一次性的，失败后换一张
    await loadCaptcha();
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  if (route.query.kicked) {
    error.value = '你的账号已在其他设备登录，已被挤下线，请重新登录';
  }
  void loadCaptcha();
});
</script>

<template>
  <div class="login-page">
    <router-link to="/" class="back">← 回到首页</router-link>

    <div class="card box">
      <div class="logo">
        <SiteLogo :size="60" :radius="20" />
      </div>
      <h1>{{ tab === 'login' ? '欢迎回来' : '加入 welog' }}</h1>
      <p class="sub">把想法写下来，和同好聊一聊</p>

      <div class="tabs">
        <button :class="{ on: tab === 'login' }" @click="switchTab('login')">登录</button>
        <button :class="{ on: tab === 'register' }" @click="switchTab('register')">注册</button>
      </div>

      <div v-if="auth.loggedIn" class="already">
        <span>当前已登录：<b>{{ auth.user?.displayName }}</b></span>
        <button class="link" @click="logout">退出后再注册另一个</button>
      </div>

      <form @submit.prevent="submit">
        <input
          v-model="username"
          class="field"
          :placeholder="tab === 'register' ? '手机号或邮箱' : '用户名 / 手机号 / 邮箱'"
          autocomplete="username"
        />
        <p v-if="tab === 'register'" class="field-tip">用户名必须是 11 位手机号或邮箱地址</p>
        <input
          v-if="tab === 'register'"
          v-model="displayName"
          class="field"
          placeholder="昵称（可选）"
          autocomplete="nickname"
        />
        <input
          v-model="password"
          class="field"
          type="password"
          :placeholder="tab === 'register' ? '密码（至少 8 位，含字母和数字）' : '密码'"
          :autocomplete="tab === 'login' ? 'current-password' : 'new-password'"
        />
        <p v-if="tab === 'login'" class="forgot">
          <router-link to="/forgot">忘记密码？</router-link>
        </p>
        <input
          v-if="tab === 'register'"
          v-model="confirm"
          class="field"
          type="password"
          placeholder="再次输入密码"
          autocomplete="new-password"
        />
        <p v-if="tab === 'register'" class="field-tip">密码至少 8 位，且要同时包含字母和数字</p>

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
          {{ busy ? '请稍候…' : tab === 'login' ? '登录' : '注册并登录' }}
        </button>
      </form>

      <p class="tip">
        {{ tab === 'login' ? '还没有账号？' : '已经有账号了？' }}
        <button class="link" @click="switchTab(tab === 'login' ? 'register' : 'login')">
          {{ tab === 'login' ? '注册一个' : '去登录' }}
        </button>
      </p>
    </div>
  </div>
</template>

<style scoped>
.login-page {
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

.logo {
  width: 60px;
  height: 60px;
  margin: 0 auto;
}

h1 {
  margin-top: 16px;
  font-size: 22px;
  letter-spacing: -0.3px;
}

.sub {
  margin-top: 7px;
  font-size: 12px;
  color: var(--muted);
}

.tabs {
  margin: 22px 0 16px;
  display: flex;
  gap: 6px;
  padding: 4px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.55);
}

.tabs button {
  flex: 1;
  height: 32px;
  border-radius: 10px;
  font-size: 12.5px;
  color: #6b8094;
}

.tabs button.on {
  background: #fff;
  color: var(--ink);
  font-weight: 600;
  box-shadow: 0 6px 14px rgba(90, 130, 170, 0.12);
}

.already {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
  padding: 9px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.9);
  font-size: 11px;
  color: #6d8398;
  text-align: left;
}

.already b {
  color: var(--ink-2);
}

.already .link {
  margin-left: auto;
  color: var(--accent-d);
  font-size: 11px;
  white-space: nowrap;
}

form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.field-tip {
  margin: -4px 0 2px;
  padding-left: 4px;
  font-size: 10px;
  color: var(--faint);
  text-align: left;
}

.forgot {
  margin: -2px 2px 0;
  text-align: right;
  font-size: 11px;
}

.forgot a {
  color: var(--accent-d);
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

.tip {
  margin-top: 18px;
  font-size: 11.5px;
  color: var(--faint);
}

.link {
  color: var(--accent-d);
  font-size: 11.5px;
}

.link:hover {
  text-decoration: underline;
}
</style>
