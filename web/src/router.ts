import { createRouter, createWebHistory } from 'vue-router';
import { useAuth } from './stores/auth';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: () => import('./views/Home.vue') },
    { path: '/login', name: 'login', component: () => import('./views/Login.vue') },
    { path: '/forgot', name: 'forgot', component: () => import('./views/Forgot.vue') },
    { path: '/reset', name: 'reset', component: () => import('./views/Reset.vue') },
    {
      path: '/verify-email',
      name: 'verify-email',
      component: () => import('./views/VerifyEmail.vue'),
    },
    { path: '/posts', name: 'posts', component: () => import('./views/Posts.vue') },
    { path: '/about', name: 'about', component: () => import('./views/About.vue') },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: () => import('./views/Dashboard.vue'),
      meta: { auth: true },
    },
    { path: '/p/:id', name: 'post', component: () => import('./views/Post.vue') },
    {
      path: '/write/:id?',
      name: 'write',
      component: () => import('./views/Write.vue'),
      meta: { auth: true },
    },
    {
      path: '/friends',
      name: 'friends',
      component: () => import('./views/Friends.vue'),
      meta: { auth: true },
    },
    {
      path: '/drafts',
      name: 'drafts',
      component: () => import('./views/Drafts.vue'),
      meta: { auth: true },
    },
    {
      path: '/my/posts',
      name: 'my-posts',
      component: () => import('./views/MyPosts.vue'),
      meta: { auth: true },
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('./views/Settings.vue'),
      meta: { auth: true },
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('./views/Admin.vue'),
      meta: { auth: true },
    },
    {
      path: '/photos',
      name: 'photos',
      component: () => import('./views/PhotoWall.vue'),
      meta: { auth: true },
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior(_to, _from, saved) {
    return saved ?? { top: 0 };
  },
});

router.beforeEach(async (to) => {
  const auth = useAuth();
  if (!auth.ready) await auth.fetchMe();
  if (to.meta.auth && !auth.user) {
    return {
      name: 'login',
      query: { next: to.fullPath, ...(auth.kicked ? { kicked: '1' } : {}) },
    };
  }
  return true;
});

export default router;
