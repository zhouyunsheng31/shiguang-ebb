import {
  json,
  verifyPassword,
  createSession,
  sessionCookie,
} from '../_lib/auth.js';
import { getState } from '../_lib/state.js';

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: '请求格式不正确' }, 400);
  }

  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');

  if (!email || !password) return json({ error: '请输入邮箱和密码' }, 400);

  const row = await env.DB.prepare(
    'SELECT id, email, name, password_hash FROM users WHERE email = ?'
  )
    .bind(email)
    .first();

  if (!row) return json({ error: '邮箱或密码不对' }, 401);

  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) return json({ error: '邮箱或密码不对' }, 401);

  const { token, maxAge } = await createSession(env, row.id);
  const state = await getState(env, row.id);

  return json(
    { user: { id: row.id, email: row.email, name: row.name }, ...state },
    200,
    { 'Set-Cookie': sessionCookie(token, maxAge) }
  );
}
