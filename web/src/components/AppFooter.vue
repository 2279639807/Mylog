<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { loadSiteInfo, siteState } from '../site';

const site = siteState;
const year = new Date().getFullYear();
const hasIcp = computed(() => !!site.icp.trim());

onMounted(() => {
  void loadSiteInfo();
});
</script>

<template>
  <footer class="site-foot">
    <div class="inner">
      <span class="cp">© {{ year }} {{ site.name }}</span>
      <i>·</i>
      <span class="slogan">{{ site.footer || '把每天的想法，存在自己的岛上' }}</span>
      <template v-if="hasIcp">
        <i>·</i>
        <a class="icp" href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">
          {{ site.icp }}
        </a>
      </template>
      <i>·</i>
      <router-link to="/about" class="lk">关于</router-link>
      <i>·</i>
      <router-link to="/posts" class="lk">文章</router-link>
    </div>
  </footer>
</template>

<style scoped>
.site-foot {
  margin-top: auto;
  padding: 18px 24px 22px;
}

.inner {
  max-width: 1080px;
  margin: 0 auto;
  padding: 10px 22px;
  border-radius: 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.9);
  box-shadow: 0 8px 22px rgba(80, 116, 152, 0.08);
  -webkit-backdrop-filter: blur(16px) saturate(120%);
  backdrop-filter: blur(16px) saturate(120%);
  font-size: 10.5px;
  color: #6d8398;
  letter-spacing: 0.02em;
  text-align: center;
}

.inner i {
  font-style: normal;
  color: #a9bccb;
}

.slogan {
  color: #7a93a7;
}

.icp {
  color: #68829a;
  white-space: nowrap;
}

.icp:hover,
.lk:hover {
  color: var(--accent-d);
}

.lk {
  color: #8ba3b6;
}

@media (max-width: 720px) {
  .site-foot {
    padding: 14px 14px 18px;
  }

  .inner {
    gap: 6px;
    font-size: 10px;
    padding: 10px 12px;
  }

  .slogan {
    display: none;
  }
}
</style>
