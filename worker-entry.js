import { onRequestPost as register } from './functions/api/register.js';
import { onRequestPost as login } from './functions/api/login.js';
import { onRequestPost as logout } from './functions/api/logout.js';
import { onRequestGet as me } from './functions/api/me.js';
import { onRequestPost as createItem } from './functions/api/items.js';
import { onRequestDelete as deleteItem } from './functions/api/items/[id].js';
import { onRequestPost as complete } from './functions/api/complete.js';
import { onRequestPost as importData } from './functions/api/import.js';

function ctx(request, env, params, waitUntil) {
  return { request, env, params, waitUntil, next: () => env.ASSETS.fetch(request) };
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    const waitUntil = context.waitUntil.bind(context);

    if (path === '/api/register' && method === 'POST') {
      return register(ctx(request, env, {}, waitUntil));
    }
    if (path === '/api/login' && method === 'POST') {
      return login(ctx(request, env, {}, waitUntil));
    }
    if (path === '/api/logout' && method === 'POST') {
      return logout(ctx(request, env, {}, waitUntil));
    }
    if (path === '/api/me' && method === 'GET') {
      return me(ctx(request, env, {}, waitUntil));
    }
    if (path === '/api/items' && method === 'POST') {
      return createItem(ctx(request, env, {}, waitUntil));
    }
    if (path === '/api/complete' && method === 'POST') {
      return complete(ctx(request, env, {}, waitUntil));
    }
    if (path === '/api/import' && method === 'POST') {
      return importData(ctx(request, env, {}, waitUntil));
    }

    const itemMatch = path.match(/^\/api\/items\/([^/]+)$/);
    if (itemMatch && method === 'DELETE') {
      return deleteItem(ctx(request, env, { id: decodeURIComponent(itemMatch[1]) }, waitUntil));
    }

    if (path.startsWith('/api/')) {
      return new Response(JSON.stringify({ error: '接口不存在' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    return env.ASSETS.fetch(request);
  },
};
