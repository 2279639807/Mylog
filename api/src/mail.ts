import nodemailer, { type Transporter } from 'nodemailer';

const HOST = process.env.SMTP_HOST ?? '';
const PORT = Number(process.env.SMTP_PORT ?? 465);
const SECURE = String(process.env.SMTP_SECURE ?? 'true') !== 'false';
const USER = process.env.SMTP_USER ?? '';
const PASS = process.env.SMTP_PASS ?? '';
const FROM =
  process.env.MAIL_FROM?.trim() || (USER ? `welog <${USER}>` : 'welog <no-reply@localhost>');

/** 配没配 SMTP：没配时本地开发把邮件打到控制台 */
export const mailReady = Boolean(HOST && USER && PASS);

let transport: Transporter | null = null;

function getTransport(): Transporter | null {
  if (!mailReady) return null;
  if (!transport) {
    transport = nodemailer.createTransport({
      host: HOST,
      port: PORT,
      secure: SECURE,
      auth: { user: USER, pass: PASS },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return transport;
}

/**
 * 发信。没配置 SMTP 时（本地开发）把内容打到控制台，
 * 可以直接复制里面的重置链接调试。
 */
export async function sendMail(msg: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<boolean> {
  const t = getTransport();
  if (!t) {
    console.log(`\n[mail:dev] to=${msg.to} subject=${msg.subject}\n${msg.text}\n`);
    return false;
  }
  await t.sendMail({
    from: FROM,
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
  });
  return true;
}
