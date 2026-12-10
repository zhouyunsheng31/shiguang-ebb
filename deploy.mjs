import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ACCOUNT = process.env.CF_ACCOUNT;
const TOKEN = process.env.CF_TOKEN;
const PROJECT = 'shiguang-ebb';
const ROOT = process.cwd();

if (!ACCOUNT || !TOKEN) {
  console.error('缺少 CF_ACCOUNT / CF_TOKEN');
  process.exit(1);
}

const files = [];
function walk(dir, base = '') {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = base ? `${base}/${name}` : name;
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, rel);
    else files.push({ path: full, name: rel });
  }
}
walk(path.join(ROOT, 'public'));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
};

const assets = files.map((f) => {
  const content = fs.readFileSync(f.path);
  return {
    name: f.name,
    content,
    contentType: TYPES[path.extname(f.name)] || 'application/octet-stream',
    hash: crypto.createHash('sha256').update(content).digest('hex').slice(0, 32),
  };
});

async function cf(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok || data.success === false) {
    throw new Error(`${url} -> ${res.status} ${JSON.stringify(data).slice(0, 500)}`);
  }
  return data;
}

console.log('1/5 获取上传凭证');
const tokenRes = await cf(
  `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/pages/projects/${PROJECT}/upload-token`
);
const jwt = tokenRes.result.jwt;

console.log('2/5 检查缺失资源');
const check = await cf('https://api.cloudflare.com/client/v4/pages/assets/check-missing', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
  body: JSON.stringify({ hashes: assets.map((a) => a.hash) }),
});
const missing = new Set(check.result || []);

console.log(`   缺 ${missing.size} / ${assets.length} 个`);
const toUpload = assets.filter((a) => missing.has(a.hash));

if (toUpload.length) {
  console.log('3/5 上传静态资源');
  const payload = toUpload.map((a) => ({
    key: a.hash,
    value: a.content.toString('base64'),
    metadata: { contentType: a.contentType },
    base64: true,
  }));
  await cf('https://api.cloudflare.com/client/v4/pages/assets/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
    body: JSON.stringify(payload),
  });
  await cf('https://api.cloudflare.com/client/v4/pages/assets/upsert-hashes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
    body: JSON.stringify({ hashes: assets.map((a) => a.hash) }),
  });
} else {
  console.log('3/5 静态资源已存在，跳过上传');
}

console.log('4/5 创建部署');
const manifest = Object.fromEntries(assets.map((a) => [`/${a.name}`, a.hash]));
const worker = fs.readFileSync(path.join(ROOT, '_worker.js'));

const form = new FormData();
form.append('manifest', JSON.stringify(manifest));
form.append('branch', 'main');
form.append('commit_message', 'feat: 拾光艾宾浩斯复习站');
form.append('commit_dirty', 'true');
form.append('_worker.js', new File([worker], '_worker.js', { type: 'application/javascript' }));

const deploy = await cf(
  `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/pages/projects/${PROJECT}/deployments`,
  { method: 'POST', body: form }
);

console.log('5/5 部署已提交');
console.log('deployment id:', deploy.result.id);
console.log('url:', deploy.result.url);
console.log('environment:', deploy.result.environment);
console.log('aliases:', deploy.result.aliases);
