import { defineStore } from 'pinia';
import { api, type User } from '../api';
import { disconnectSocket } from '../socket';
import { usePlayer } from './player';

export const useAuth = defineStore('auth', {
  state: () => ({
    user: null as User | null,
    ready: false,
    /** 之前是登录状态，后来会话失效（被别处登录顶掉） */
    kicked: false,
  }),
  getters: {
    loggedIn: (s) => !!s.user,
  },
  actions: {
    async fetchMe() {
      const hadUser = !!this.user;
      try {
        const { user } = await api.get<{ user: User | null }>('/auth/me');
        this.user = user;
        if (hadUser && !user) this.kicked = true;
      } catch {
        this.user = null;
      } finally {
        this.ready = true;
      }
    },
    async login(username: string, password: string, captcha: { id: string; code: string }) {
      const { user } = await api.post<{ user: User }>('/auth/login', {
        username,
        password,
        captchaId: captcha.id,
        captchaCode: captcha.code,
      });
      this.user = user;
      this.kicked = false;
      return user;
    },
    async register(
      username: string,
      password: string,
      displayName: string | undefined,
      captcha: { id: string; code: string },
      email: string,
      emailCode: string
    ) {
      const { user } = await api.post<{ user: User }>('/auth/register', {
        username,
        password,
        displayName,
        captchaId: captcha.id,
        captchaCode: captcha.code,
        email,
        emailCode,
      });
      this.user = user;
      this.kicked = false;
      return user;
    },
    async logout() {
      try {
        await api.post('/auth/logout');
      } finally {
        this.user = null;
        this.kicked = false;
        disconnectSocket();
        usePlayer().stop();
      }
    },
  },
});
