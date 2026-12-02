<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    marked?: number[];
    checkedDates?: string[];
    canCheckin?: boolean;
    checkedToday?: boolean;
    step?: number;
  }>(),
  {
    marked: () => [],
    checkedDates: () => [],
    canCheckin: false,
    checkedToday: false,
    step: 10,
  }
);

const emit = defineEmits<{ checkin: [] }>();

const WEEK = ['一', '二', '三', '四', '五', '六', '日'];

const now = new Date();

const ymd = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const title = computed(
  () =>
    `${now.getFullYear()} / ${String(now.getMonth() + 1).padStart(2, '0')} / ${String(now.getDate()).padStart(2, '0')}`
);

const cells = computed(() => {
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7; // 周一为第一列
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const out: { day: number | null; today: boolean; has: boolean; signed: boolean; date: string }[] =
    [];
  for (let i = 0; i < lead; i++) {
    out.push({ day: null, today: false, has: false, signed: false, date: '' });
  }
  for (let d = 1; d <= days; d++) {
    const date = ymd(now.getFullYear(), now.getMonth() + 1, d);
    out.push({
      day: d,
      today: d === now.getDate(),
      has: props.marked.includes(d),
      signed: props.checkedDates.includes(date),
      date,
    });
  }
  return out;
});

const canSign = computed(() => props.canCheckin && !props.checkedToday);

function onClick(c: { today: boolean; signed: boolean }) {
  if (!c.today || !canSign.value) return;
  emit('checkin');
}
</script>

<template>
  <div class="card calendar">
    <div class="cal-head">
      <b>{{ title }}</b>
      <span class="wk">周{{ WEEK[(now.getDay() + 6) % 7] }}</span>
    </div>
    <div class="cal-week">
      <span v-for="w in WEEK" :key="w">{{ w }}</span>
    </div>
    <div class="cal-grid">
      <span
        v-for="(c, i) in cells"
        :key="i"
        :class="{
          today: c.today,
          has: c.has,
          signed: c.signed,
          dim: !c.day,
          clickable: c.today && canSign,
        }"
        :title="c.signed ? '这天签到过' : ''"
        @click="onClick(c)"
      >
        <b v-if="c.today">{{ c.day }}</b>
        <template v-else>{{ c.day ?? '' }}</template>
      </span>
    </div>

    <p class="cal-foot">
      <template v-if="checkedToday">今天已签到 ✓</template>
      <template v-else-if="canCheckin">点今天的日期签到 <b>+{{ step }}</b> 积分</template>
      <template v-else>登录后可以每日签到</template>
    </p>
  </div>
</template>

<style scoped>
.calendar {
  padding: 16px 18px 12px;
  display: flex;
  flex-direction: column;
}

.cal-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: #7c93a6;
}

.cal-head b {
  font-size: 11.5px;
  font-weight: 600;
  color: #4e6a80;
}

.wk {
  margin-left: auto;
  color: #a7bac9;
}

.cal-week {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  margin-top: 12px;
  font-size: 10px;
  color: #a2b6c6;
  text-align: center;
}

.cal-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  grid-auto-rows: minmax(28px, 1fr);
  flex: 1;
  margin-top: 6px;
  font-size: 11.5px;
  color: #6a8398;
  text-align: center;
}

.cal-grid span {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}

.cal-grid span.dim {
  color: transparent;
}

.cal-grid span.clickable {
  cursor: pointer;
}

.cal-grid span.clickable:hover::before {
  content: '';
  position: absolute;
  width: 25px;
  height: 25px;
  border-radius: 50%;
  background: rgba(111, 214, 193, 0.22);
}

.cal-grid span.today {
  color: #fff;
}

.cal-grid span.today::before {
  content: '';
  position: absolute;
  width: 25px;
  height: 25px;
  border-radius: 50%;
  background: linear-gradient(135deg, #65d3ed, #4c9fe4);
  box-shadow: 0 6px 14px rgba(76, 168, 214, 0.35);
}

.cal-grid span.today b {
  position: relative;
  z-index: 1;
  font-weight: 600;
}

.cal-grid span.has::after {
  content: '';
  position: absolute;
  bottom: 1px;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #6fd6c1;
}

.cal-grid span.signed::after {
  content: '';
  position: absolute;
  bottom: 1px;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #f2b45c;
}

.cal-grid span.today.signed::after {
  background: #ffe2a8;
}

.cal-grid span.today.has::after {
  background: #fff;
}

.cal-foot {
  margin-top: 8px;
  font-size: 9.5px;
  color: #9fb4c5;
  text-align: center;
}

.cal-foot b {
  color: #e09a3d;
  font-weight: 600;
}
</style>
