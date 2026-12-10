import { json, getSessionUser } from '../_lib/auth.js';
import { getState } from '../_lib/state.js';

export async function onRequestGet({ request, env }) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ user: null, items: [], reviews: [] }, 401);
  const state = await getState(env, user.id);
  return json({ user, ...state });
}
