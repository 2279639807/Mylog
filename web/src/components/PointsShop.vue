<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api';
import { useAuth } from '../stores/auth';
import { notify } from '../toast';
import Icon from './Icon.vue';

interface ShopItem {
  id: string;
  name: string;
  desc: string;
  cost: number;
  icon: string;
  once?: boolean;
}

interface Owned {
  photoBonus: number;
  avatarRing: boolean;
  title: string | null;
}

const auth = useAuth();
const router = useRouter();

const points = ref(0);
const days = ref(0);
const items = ref<ShopItem[]>([]);
const owned = ref<Owned>({ photoBonus: 0, avatarRing: false, title: null });
const open = ref(false);
const busy = ref('');
const loaded = ref(false);

const isOwned = (item: ShopItem) => {
  if (item.id === 'ring') return owned.value.avatarRing;
  if (item.id === 'title_night') return owned.value.title === '夜航员';
  if (item.id === 'title_keeper') return owned.value.title === '守岛人';
  return false;
};

async function load() {
  if (!auth.user) {
    loaded.value = true;
    return;
  }
  try {
    const [c, s] = await Promise.all([
      api.get<{ points: number; days: number }>('/checkin'),
      api.get<{ items: ShopItem[]; owned: Owned }>('/shop'),
    ]);
    points.value = c.points;
    days.value = c.days;
    items.value = s.items;
    owned.value = s.owned;
  } catch {
    /* 未登录 / 网络问题就保持 0 */
  } finally {
    loaded.value = true;
  }
}

async function redeem(item: ShopItem) {
  if (busy.value) return;
  busy.value = item.id;
  try {
    const res = await api.post<{ points: number; owned: Owned }>('/shop/redeem', { id: item.id });
    points.value = res.points;
    owned.value = res.owned;
    notify.ok(`兑换成功：${item.name}`);
    await auth.fetchMe();
  } catch (e: any) {
    notify.err(e?.message ?? '兑换失败');
  } finally {
    busy.value = '';
  }
}

function openShop() {
  if (!auth.user) {
    router.push('/login?next=/');
    return;
  }
  open.value = true;
}

onMounted(load);
</script>

<template>
  <section class="card shop" :class="{ guest: !auth.user }" @click="openShop">
    <div class="s-head">
      <b>积分商店</b>
      <span v-if="auth.user" class="chip">{{ points }} 分</span>
      <span class="go">{{ auth.user ? '进去逛逛' : '登录开启' }} <Icon name="chevron" :size="10" /></span>
    </div>

    <div v-if="auth.user" class="s-body">
      <div class="stat">
        <b>{{ points }}</b>
        <span>总积分</span>
      </div>
      <div class="line" />
      <div class="stat">
        <b>{{ days }}</b>
        <span>签到天数</span>
      </div>
    </div>
    <div v-else class="guest-tip">
      <Icon name="coin" :size="16" />
      <span>登录后可以签到攒积分、换小玩意</span>
    </div>
  </section>

  <Teleport to="body">
    <Transition name="fade">
      <div v-if="open" class="mask" @click.self="open = false">
        <div class="panel">
          <button class="close" @click="open = false"><Icon name="x" :size="14" /></button>
          <div class="p-head">
            <div>
              <b>积分商店</b>
              <span>每天签到 +10，攒够了来换点东西</span>
            </div>
            <strong>{{ points }}<i>分</i></strong>
          </div>

          <div class="list">
            <div v-for="it in items" :key="it.id" class="item">
              <span class="ico"><Icon :name="it.icon" :size="16" /></span>
              <span class="tx">
                <b>{{ it.name }}</b>
                <span>{{ it.desc }}</span>
              </span>
              <button
                class="buy"
                :class="{ owned: isOwned(it) }"
                :disabled="busy === it.id || isOwned(it) || points < it.cost"
                @click="redeem(it)"
              >
                {{ isOwned(it) ? '已拥有' : points < it.cost ? `${it.cost} 分` : `兑换 ${it.cost}` }}
              </button>
            </div>
          </div>

          <p class="tip">
            已兑换：照片墙 +{{ owned.photoBonus }} 张{{ owned.avatarRing ? ' · 头像光环' : '' }}{{
              owned.title ? ' · 称号「' + owned.title + '」' : ''
            }}
          </p>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.shop {
  padding: 16px 18px;
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease;
}

.shop:hover {
  transform: translateY(-2px);
  box-shadow: 0 22px 48px rgba(80, 116, 152, 0.18);
}

.s-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.s-head b {
  font-size: 12.5px;
  font-weight: 600;
}

.s-head .go {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 10px;
  color: #8fb0c6;
}

.s-body {
  margin-top: 14px;
  display: flex;
  align-items: center;
  gap: 18px;
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.stat b {
  font-family: 'Segoe UI', 'Microsoft YaHei UI', sans-serif;
  font-size: 26px;
  line-height: 1;
  color: #4f7d99;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.stat span {
  font-size: 9.5px;
  color: #9fb4c5;
}

.line {
  width: 1px;
  height: 30px;
  background: rgba(150, 180, 205, 0.25);
}

.guest-tip {
  margin-top: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 10.5px;
  color: #8fa6b8;
}

/* 弹窗 */
.mask {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(226, 238, 248, 0.6);
  -webkit-backdrop-filter: blur(16px) saturate(120%);
  backdrop-filter: blur(16px) saturate(120%);
}

.panel {
  position: relative;
  width: min(430px, 100%);
  padding: 24px 22px 18px;
  border-radius: 24px;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.96);
  box-shadow: 0 34px 80px rgba(50, 85, 115, 0.24);
}

.close {
  position: absolute;
  top: 14px;
  right: 14px;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #8fa3b4;
  background: rgba(255, 255, 255, 0.75);
}

.close:hover {
  color: #d9536a;
  background: #fff;
}

.p-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-right: 28px;
}

.p-head b {
  display: block;
  font-size: 16px;
  font-weight: 700;
}

.p-head span {
  display: block;
  margin-top: 4px;
  font-size: 10.5px;
  color: var(--faint);
}

.p-head strong {
  font-family: 'Segoe UI', sans-serif;
  font-size: 24px;
  color: #3f9d84;
  line-height: 1;
}

.p-head strong i {
  font-style: normal;
  font-size: 10px;
  margin-left: 2px;
  color: #8fa6b8;
}

.ok,
.err {
  margin-top: 10px;
  font-size: 11px;
}

.ok {
  color: #3f9d84;
}

.err {
  color: #d9536a;
}

.list {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.65);
  border: 1px solid rgba(255, 255, 255, 0.9);
}

.ico {
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #4e9be6;
  background: rgba(79, 195, 227, 0.14);
}

.tx {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.tx b {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-2);
}

.tx span {
  font-size: 9.5px;
  color: var(--faint);
  line-height: 1.5;
}

.buy {
  flex: none;
  height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  color: #fff;
  background: linear-gradient(135deg, #6fd4ee, #4e9be6);
  box-shadow: 0 6px 14px rgba(76, 168, 214, 0.28);
}

.buy:disabled {
  color: #9fb4c5;
  background: rgba(150, 180, 205, 0.18);
  box-shadow: none;
}

.tip {
  margin-top: 12px;
  font-size: 9.5px;
  color: #9fb4c5;
  text-align: center;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.16s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
