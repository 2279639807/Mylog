/**
 * 演示数据：npm run seed
 * 会创建一个演示账号（welog / welog123456）和三篇文章。
 * 正式站点可以跳过这一步，直接注册自己的账号。
 */
import { db } from './db.js';
import { hashPassword } from './auth.js';

const users = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as any).n as number;
if (users > 0) {
  console.log('数据库里已经有用户了，跳过 seed。');
  process.exit(0);
}

const info = db
  .prepare('INSERT INTO users (username, password_hash, display_name, bio) VALUES (?, ?, ?, ?)')
  .run('welog', hashPassword('welog123456'), '岛主', '在自己的岛上，写点东西。');

const uid = Number(info.lastInsertRowid);

const posts = [
  {
    title: '在阿那亚的三天，我戒掉了手机',
    content: `第一天我每隔十分钟就想摸口袋，第二天开始注意到海风是有味道的，第三天我在沙滩上坐了两个小时，什么都没做，却觉得前所未有的清醒。

## 把手机留在房间

这不是什么自律实验，只是忘记带充电器。

> 我们害怕的不是错过消息，而是被世界落下。

回程的火车上，我重新打开了所有 App，但把通知关掉了。`,
  },
  {
    title: '做一个会呼吸的时钟，只用了 200 行',
    content: `没有框架，没有依赖，只有一个 \`requestAnimationFrame\` 和对细节的偏执。

\`\`\`js
function tick(t) {
  const s = t / 1000;
  ctx.clearRect(0, 0, w, h);
  drawHand(s, 1);
  requestAnimationFrame(tick);
}
\`\`\`

真正难的不是画表盘，而是让秒针在每一帧里都显得「合理」。`,
  },
  {
    title: '为什么好的空状态，比漂亮的首页更重要',
    content: `用户第一次打开产品时看到的那片空白，才是产品真正的第一印象。

- 告诉用户这里将会有什么
- 给一个可以立刻完成的动作
- 别用插画掩盖没有内容的事实`,
  },
];

const ins = db.prepare('INSERT INTO posts (user_id, title, content) VALUES (?, ?, ?)');
for (const p of posts) ins.run(uid, p.title, p.content);

console.log('演示数据已写入：账号 welog / welog123456，3 篇文章。');
