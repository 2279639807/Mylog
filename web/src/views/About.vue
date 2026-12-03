<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { loadSiteInfo, siteState } from '../site';

onMounted(() => void loadSiteInfo());

const custom = computed(() => (siteState.about || '').trim());
const html = computed(() =>
  custom.value ? DOMPurify.sanitize(marked.parse(custom.value, { async: false }) as string) : ''
);
</script>

<template>
  <div class="page">
    <router-link to="/" class="back">← 首页</router-link>

    <article class="card pad">
      <div class="eyebrow">About</div>
      <h1>关于 {{ siteState.name }}</h1>

      <!-- 站长在「设置 → 站点信息」里写了内容就用它，没写就显示默认介绍 -->
      <div v-if="custom" class="md about-md" v-html="html" />

      <template v-else>
        <p class="lead">
          welog 是一个很小的个人站点：可以写长一点的博客，也可以加几个聊得来的好友，随时说两句话。
          没有推荐算法，没有热搜，只有你自己愿意留下的东西。
        </p>

        <h2>为什么叫 welog</h2>
        <p>we + log：我们的记录。写成博客是记录，和朋友聊天也是记录，都值得留在一个地方。</p>

        <h2>技术栈</h2>
        <ul>
          <li><b>前端</b>：Vue 3 + Vite + TypeScript，纯静态，玻璃拟态界面</li>
          <li><b>后端</b>：Node 22 + Fastify + TypeScript</li>
          <li><b>数据库</b>：SQLite（单文件，备份就是拷一个文件）</li>
          <li><b>实时</b>：WebSocket（在线状态、新消息推送）</li>
          <li><b>部署</b>：Docker Compose + Caddy 自动 HTTPS</li>
        </ul>

        <h2>联系</h2>
        <p>有问题或者想提建议，可以在站内给站长发一条消息。</p>
      </template>
    </article>
  </div>
</template>

<style scoped>
.page {
  max-width: 640px;
  margin: 0 auto;
  padding: 44px 20px 80px;
}

.back {
  font-size: 12px;
  color: #6d8398;
}

.card {
  margin-top: 16px;
  padding: 32px 32px 28px;
}

h1 {
  margin-top: 10px;
  font-size: 26px;
  letter-spacing: -0.5px;
}

.lead {
  margin-top: 14px;
  font-size: 14px;
  line-height: 1.95;
  color: #3d5165;
}

h2 {
  margin-top: 26px;
  font-size: 15px;
}

p {
  margin-top: 10px;
  font-size: 13px;
  line-height: 1.9;
  color: var(--muted);
}

ul {
  margin-top: 10px;
  padding-left: 1.2em;
  list-style: disc;
  font-size: 13px;
  line-height: 2;
  color: var(--muted);
}

b {
  color: var(--ink-2);
}

.about-md {
  margin-top: 14px;
}
</style>
