<script setup lang="ts">
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import { api, ApiError } from '../api';

const route = useRoute();
const token = String(route.query.token ?? '');
const state = ref<'idle' | 'busy' | 'ok' | 'error'>('idle');
const message = ref('');
const email = ref('');

/** 故意用「点一下按钮才提交」：邮件客户端的链接预取只会发 GET，不会把一次性 token 用掉 */
async function confirm() {
  if (!token) {
    state.value = 'error';
    message.value = '链接不完整，缺少验证参数';
    return;
  }
  state.value = 'busy';
  try {
    const res = await api.post<{ ok: boolean; email: string }>('/auth/verify-email', { token });
    email.value = res.email;
    state.value = 'ok';
  } catch (e) {
    state.value = 'error';
    message.value = e instanceof ApiError ? e.message : '验证失败，稍后再试';
  }
}
</script>

<template>
  <div class="page">
    <router-link to="/" class="back">← 回到首页</router-link>

    <div class="card box">
      <template v-if="state === 'idle'">
        <div class="ok-icon">@</div>
        <h1>验证邮箱</h1>
        <p class="sub">点下面的按钮，把这个邮箱绑定到你的 welog 账号。<br />链接 24 小时内有效。</p>
        <button class="pill primary submit" @click="confirm">确认绑定</button>
      </template>

      <template v-else-if="state === 'busy'">
        <div class="spin" />
        <p class="sub">正在验证邮箱…</p>
      </template>

      <template v-else-if="state === 'ok'">
        <div class="ok-icon">✓</div>
        <h1>邮箱已验证</h1>
        <p class="sub">
          <b>{{ email }}</b> 已经绑定到你的账号。<br />
          以后忘记密码可以用它重置。
        </p>
        <router-link to="/settings" class="pill primary submit">去账号设置</router-link>
      </template>

      <template v-else>
        <div class="bad-icon">!</div>
        <h1>验证失败</h1>
        <p class="sub">{{ message }}<br />链接 24 小时内有效，过期的话去「设置 → 账号安全」重新发送。</p>
        <router-link to="/settings" class="pill primary submit">去账号设置</router-link>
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
  padding: 34px 30px 28px;
  text-align: center;
}

h1 {
  font-size: 20px;
  margin-bottom: 2px;
}

.sub {
  margin: 10px 0 18px;
  font-size: 12.5px;
  line-height: 1.9;
  color: var(--muted);
}

.submit {
  height: 44px;
  font-size: 13px;
}

.ok-icon,
.bad-icon {
  width: 52px;
  height: 52px;
  margin: 0 auto 14px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 24px;
  color: #fff;
}

.ok-icon {
  background: linear-gradient(135deg, #5acbe9, #4c9fe4);
}

.bad-icon {
  background: linear-gradient(135deg, #f0a4b4, #e0708a);
}

.spin {
  width: 34px;
  height: 34px;
  margin: 8px auto 16px;
  border-radius: 50%;
  border: 3px solid rgba(79, 195, 227, 0.25);
  border-top-color: #4fc3e3;
  animation: turn 0.8s linear infinite;
}

@keyframes turn {
  to {
    transform: rotate(360deg);
  }
}
</style>
