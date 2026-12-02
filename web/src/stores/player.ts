import { defineStore } from 'pinia';
import { api } from '../api';
import { BUILTIN_TRACKS, type Track } from '../music';
import { notify } from '../toast';

interface SongRow {
  id: number;
  title: string;
  url: string;
}

/**
 * 全局播放器：Audio 对象放在模块级，不跟着组件销毁，
 * 所以切页面、进编辑器都不会停，和组件只是共用这份状态。
 */
let audio: HTMLAudioElement | null = null;

export const usePlayer = defineStore('player', {
  state: () => ({
    tracks: [...BUILTIN_TRACKS] as Track[],
    currentId: (localStorage.getItem('welog-track') || BUILTIN_TRACKS[0].id) as string,
    playing: false,
    cur: 0,
    dur: 0,
    inited: false,
  }),

  getters: {
    current(state): Track {
      return state.tracks.find((t) => t.id === state.currentId) ?? state.tracks[0];
    },
    index(state): number {
      return state.tracks.findIndex((t) => t.id === state.currentId);
    },
    pct(state): number {
      return state.dur > 0 ? Math.min(100, (state.cur / state.dur) * 100) : 0;
    },
  },

  actions: {
    init() {
      if (audio) {
        this.inited = true;
        return;
      }
      const a = new Audio();
      a.preload = 'metadata';
      a.volume = 0.72;
      a.addEventListener('play', () => (this.playing = true));
      a.addEventListener('pause', () => (this.playing = false));
      a.addEventListener('ended', () => this.step(1));
      a.addEventListener('timeupdate', () => (this.cur = a.currentTime));
      a.addEventListener('loadedmetadata', () => {
        this.dur = Number.isFinite(a.duration) ? a.duration : 0;
      });
      a.addEventListener('error', () => {
        if (a.src) notify.err('这首加载失败了，换一首试试');
      });
      audio = a;
      this.inited = true;

      if (!this.tracks.some((t) => t.id === this.currentId)) {
        this.currentId = this.tracks[0].id;
      }
      this.load(this.current, false);
    },

    load(track: Track, autoplay = false) {
      this.currentId = track.id;
      localStorage.setItem('welog-track', track.id);
      this.cur = 0;
      this.dur = 0;
      if (!audio) return;
      audio.src = track.url;
      audio.load();
      if (autoplay) void audio.play().catch(() => (this.playing = false));
    },

    toggle() {
      if (!audio) this.init();
      if (!audio) return;
      if (!audio.src) {
        this.load(this.current, true);
        return;
      }
      if (audio.paused) void audio.play().catch(() => (this.playing = false));
      else audio.pause();
    },

    step(dir: number) {
      if (!this.tracks.length) return;
      const i = this.index < 0 ? 0 : this.index;
      const next = (i + dir + this.tracks.length) % this.tracks.length;
      this.load(this.tracks[next], true);
    },

    seek(ratio: number) {
      if (!audio || !this.dur) return;
      audio.currentTime = Math.min(1, Math.max(0, ratio)) * this.dur;
      this.cur = audio.currentTime;
    },

    /** 退出登录时把音乐停掉 */
    stop() {
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      this.playing = false;
      this.cur = 0;
    },

    async loadMine() {
      try {
        const { songs } = await api.get<{ songs: SongRow[] }>('/songs');
        for (const s of songs) {
          if (this.tracks.some((t) => t.id === `u${s.id}`)) continue;
          this.tracks.push({
            id: `u${s.id}`,
            songId: s.id,
            title: s.title,
            artist: '我上传的',
            url: s.url,
            own: true,
          });
        }
      } catch {
        /* 没登录就只听内置的 */
      }
    },

    addTrack(track: Track) {
      this.tracks.push(track);
      this.load(track, true);
    },

    async remove(track: Track) {
      if (!track.songId) return;
      await api.del(`/songs/${track.songId}`);
      this.tracks = this.tracks.filter((t) => t.id !== track.id);
      if (this.currentId === track.id) {
        this.load(this.tracks[0] ?? BUILTIN_TRACKS[0], false);
        this.playing = false;
      }
    },

    fmt(sec: number) {
      return sec;
    },
  },
});
