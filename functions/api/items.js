import { json, requireUser } from '../_lib/auth.js';
import { getState } from '../_lib/state.js';
import { INTERVALS, DAY } from '../_lib/ebb.js';

export async function onRequestPost({ request, env }) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: '请求格式不正确' }, 400);
  }

  const title = String(body.title || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!title) return json({ error: '写点什么吧' }, 400);

  const now = Date.now();
  const itemId = crypto.randomUUID();
  const reviewId = crypto.randomUUID();
  const dueAt = now + INTERVALS[0] * DAY;

  await env.DB.prepare(
    'INSERT INTO items (id, user_id, title, created_at) VALUES (?, ?, ?, ?)'
  )
    .bind(itemId, user.id, title, now)
    .run();

  await env.DB.prepare(
    'INSERT INTO reviews (id, item_id, user_id, stage, due_at, completed_at, duration_sec, created_at) VALUES (?, ?, ?, ?, ?, NULL, 0, ?)'
  )
    .bind(reviewId, itemId, user.id, 0, dueAt, now)
    .run();

  const state = await getState(env, user.id);
  return json(
    {
      ...state,
      item: { id: itemId, title, created_at: now },
      review: {
        id: reviewId,
        item_id: itemId,
        stage: 0,
        due_at: dueAt,
        completed_at: null,
        duration_sec: 0,
        title,
      },
    },
    201
  );
}
