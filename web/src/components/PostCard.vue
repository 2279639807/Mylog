<script setup lang="ts">
import type { PostItem } from '../api';
import { fmtDate } from '../api';
import Avatar from './Avatar.vue';
import Icon from './Icon.vue';

defineProps<{ post: PostItem }>();
</script>

<template>
  <router-link :to="`/p/${post.id}`" class="pcard">
    <img v-if="post.coverThumb || post.cover" :src="post.coverThumb || post.cover || ''" class="cover" alt="" />
    <div class="head">
      <Avatar :name="post.author.displayName" :src="post.author.avatar" :size="28" />
      <span class="who">
        <b>{{ post.author.displayName }}</b>
        <i>{{ fmtDate(post.createdAt) }}</i>
      </span>
      <span class="likes"><Icon name="heart" :size="13" /> {{ post.likes }}</span>
    </div>
    <h3>{{ post.title }}</h3>
    <p>{{ post.excerpt }}</p>
  </router-link>
</template>

<style scoped>
.pcard {
  display: block;
  padding: 14px 15px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.85);
  transition: background 0.18s ease, transform 0.18s ease;
}

.pcard:hover {
  background: rgba(255, 255, 255, 0.85);
  transform: translateY(-1px);
}

.cover {
  width: 100%;
  height: 108px;
  object-fit: cover;
  border-radius: 12px;
  margin-bottom: 10px;
  display: block;
}

.head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.who {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.who b {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-2);
}

.who i {
  font-style: normal;
  font-size: 9.5px;
  color: var(--faint);
}

.likes {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10.5px;
  color: #ef7d94;
}

h3 {
  margin-top: 9px;
  font-size: 14px;
  line-height: 1.5;
  font-weight: 700;
  color: var(--ink);
}

p {
  margin-top: 6px;
  font-size: 11.5px;
  line-height: 1.75;
  color: var(--muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
