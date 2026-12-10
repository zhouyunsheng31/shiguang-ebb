import { INTERVALS } from './ebb.js';

export async function getState(env, userId) {
  const itemsRow = await env.DB.prepare(
    'SELECT id, title, created_at FROM items WHERE user_id = ? ORDER BY created_at ASC'
  )
    .bind(userId)
    .all();
  const reviewsRow = await env.DB.prepare(
    `SELECT r.id, r.item_id, r.stage, r.due_at, r.completed_at, r.duration_sec, i.title
     FROM reviews r
     JOIN items i ON i.id = r.item_id AND i.user_id = r.user_id
     WHERE r.user_id = ?
     ORDER BY r.due_at ASC`
  )
    .bind(userId)
    .all();
  return {
    items: itemsRow.results || [],
    reviews: reviewsRow.results || [],
  };
}

export { INTERVALS };
