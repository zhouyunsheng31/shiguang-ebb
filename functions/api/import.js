import { json, requireUser } from '../_lib/auth.js';
import { getState } from '../_lib/state.js';

// 把本机（未登录时）的记录合并到账号里，避免登录后丢数据
export async function onRequestPost({ request, env }) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: '请求格式不正确' }, 400);
  }

  const items = Array.isArray(body.items) ? body.items.slice(0, 800) : [];
  const reviews = Array.isArray(body.reviews) ? body.reviews.slice(0, 4000) : [];

  const existing = await env.DB.prepare('SELECT id FROM items WHERE user_id = ?')
    .bind(user.id)
    .all();
  const known = new Set((existing.results || []).map((r) => r.id));

  let imported = 0;

  for (const item of items) {
    if (!item || typeof item.id !== 'string' || typeof item.title !== 'string') continue;
    if (!item.id || item.id.length > 64) continue;
    const title = item.title.trim().slice(0, 80);
    if (!title) continue;
    const createdAt = Number(item.created_at) || Date.now();
    const res = await env.DB.prepare(
      'INSERT OR IGNORE INTO items (id, user_id, title, created_at) VALUES (?, ?, ?, ?)'
    )
      .bind(item.id, user.id, title, createdAt)
      .run();
    if (res.meta && res.meta.changes > 0) {
      known.add(item.id);
      imported += 1;
    }
  }

  for (const review of reviews) {
    if (!review || typeof review.id !== 'string' || review.id.length > 64) continue;
    if (!known.has(review.item_id)) continue;
    const stage = Math.max(0, Math.min(30, Number(review.stage) || 0));
    const dueAt = Number(review.due_at);
    if (!Number.isFinite(dueAt)) continue;
    const completedAt = review.completed_at ? Number(review.completed_at) : null;
    const duration = Math.max(0, Number(review.duration_sec) || 0);
    await env.DB.prepare(
      'INSERT OR IGNORE INTO reviews (id, item_id, user_id, stage, due_at, completed_at, duration_sec, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
      .bind(
        review.id,
        review.item_id,
        user.id,
        stage,
        dueAt,
        completedAt,
        duration,
        Number(review.created_at) || Date.now()
      )
      .run();
  }

  const state = await getState(env, user.id);
  return json({ ...state, imported });
}
