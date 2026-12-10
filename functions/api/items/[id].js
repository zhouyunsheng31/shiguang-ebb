import { json, requireUser } from '../../_lib/auth.js';
import { getState } from '../../_lib/state.js';

export async function onRequestDelete({ request, env, params }) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;

  const id = String(params.id || '');
  if (!id) return json({ error: '缺少条目' }, 400);

  await env.DB.prepare('DELETE FROM reviews WHERE item_id = ? AND user_id = ?')
    .bind(id, user.id)
    .run();
  await env.DB.prepare('DELETE FROM items WHERE id = ? AND user_id = ?')
    .bind(id, user.id)
    .run();

  const state = await getState(env, user.id);
  return json(state);
}
