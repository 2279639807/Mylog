/**
 * 本地开发时可选读取 api/.env（生产环境由 docker-compose 注入环境变量）。
 * 必须作为 index.ts 的第一个 import，保证在 auth.ts / mail.ts 读 env 之前执行。
 */
import { existsSync } from 'node:fs';
import path from 'node:path';

const file = path.join(process.cwd(), '.env');

if (existsSync(file)) {
  try {
    process.loadEnvFile(file);
  } catch {
    /* .env 写错了就当没有，生产环境靠 docker 注入 */
  }
}
