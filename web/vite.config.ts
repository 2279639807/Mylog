import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    // 编辑器保存时会在同目录留下 .xxx.tmpdir，chokidar 去 watch 它会 EBUSY 崩溃
    watch: { ignored: ['**/*.tmpdir/**', '**/*.tmp'] },
    proxy: {
      '/api': { target: 'http://127.0.0.1:8080', changeOrigin: true },
      '/ws': { target: 'ws://127.0.0.1:8080', ws: true },
      '/uploads': { target: 'http://127.0.0.1:8080', changeOrigin: true },
      '/favicon.ico': { target: 'http://127.0.0.1:8080', changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      output: {
        manualChunks: { vendor: ['vue', 'vue-router', 'pinia', 'marked', 'dompurify'] },
      },
    },
  },
});
