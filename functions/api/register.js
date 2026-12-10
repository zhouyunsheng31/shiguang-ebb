import {
  json,
  hashPassword,
  createSession,
  sessionCookie,
} from '../_lib/auth.js';
import { getState } from '../_lib/state.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: '请求格式不正确' }, 400);
  }

  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const name = String(body.name || '').trim().slice(0, 24);

  if (!EMAIL_RE.test(email)) return json({ error: '请输入有效的邮箱地址' }, 400);
  if (password.length < 6) return json({ error: '密码至少需要 6 位' }, 400);
  if (password.length > 72) return json({ error: '密码太长了' }, 400);
  if (!name) return json({ error: '给自己起个昵称吧' }, 400);

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?')
    .bind(email)
    .first();
  if (existing) return json({ error: '这个邮箱已经注册过了，直接登录吧' }, 409);

  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  const now = Date.now();

  await env.DB.prepare(
    'INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(id, email, name, passwordHash, now)
    .run();

  const { token, maxAge } = await createSession(env, id);
  const state = await getState(env, id);

  return json(
    { user: { id, email, name }, ...state },
    200,
    { 'Set-Cookie': sessionCookie(token, maxAge) }
  );
}
