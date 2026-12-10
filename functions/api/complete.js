import { json, requireUser } from '../_lib/auth.js';
import { getState } from '../_lib/state.js';
import { nextDue } from '../_lib/ebb.js';

export async function onRequestPost({ request, env }) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: '请求格式不正确' }, 400);
  }

  const ids = Array.isArray(body.ids)
    ? body.ids.filter((x) => typeof x === 'string').slice(0, 300)
    : [];
  if (!ids.length) return json({ error: '没有要完成的复习' }, 400);

  const duration = Math.max(0, Math.min(86400, Number(body.duration_sec) || 0));
  const now = Date.now();
  const placeholders = ids.map(() => '?').join(',');

  const rows = await env.DB.prepare(
    `SELECT id, item_id, stage, due_at FROM reviews
     WHERE user_id = ? AND completed_at IS NULL AND id IN (${placeholders})`
  )
    .bind(user.id, ...ids)
    .all();

  const due = rows.results || [];

  for (const row of due) {
    await env.DB.prepare(
      'UPDATE reviews SET completed_at = ?, duration_sec = ? WHERE id = ? AND user_id = ? AND completed_at IS NULL'
    )
      .bind(now, duration, row.id, user.id)
      .run();

    const dueAt = nextDue(row.stage, row.due_at, now);
    if (dueAt) {
      await env.DB.prepare(
        'INSERT INTO reviews (id, item_id, user_id, stage, due_at, completed_at, duration_sec, created_at) VALUES (?, ?, ?, ?, ?, NULL, 0, ?)'
      )
        .bind(
          crypto.randomUUID(),
          row.item_id,
          user.id,
          row.stage + 1,
          dueAt,
          now
        )
        .run();
    }
  }

  const state = await getState(env, user.id);
  return json({ ...state, completed: due.length });
}
