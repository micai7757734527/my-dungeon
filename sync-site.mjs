// 我的地下城 · GitHub Pages 增量同步（Git Data API 批量提交）
// 用法: node sync-site.mjs [--dry]
// 令牌来自同目录 deploy-token.txt（不会打印）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const ROOT_DIR = decodeURIComponent(ROOT);
const OWNER = 'micai7757734527';
const REPO = 'my-dungeon';
const BRANCH = 'main';
const DRY = process.argv.includes('--dry');

const token = fs.readFileSync(path.join(ROOT_DIR, 'deploy-token.txt'), 'utf8').trim();
if (!token) throw new Error('缺少 deploy-token.txt');
const API = 'https://api.github.com';
const H = { Authorization: `token ${token}`, 'User-Agent': 'my-dungeon-sync', Accept: 'application/vnd.github+json' };

const exclDir = /[\\/](备份-[^\\/]*|\.qa|\.screenshots|\.trae[^\\/]*|\.zwork|godot|unreal|tests|docs|art_gen|Python|node_modules|_voice_raw)([\\/]|$)/;
const exclFile = /(\.bak$|\.diff_|^_|_probe\.html$|_verify\.html$|^预览-|^动画预览|^deploy-token\.txt$|^deploy-mydungeon\.ps1$|^sync-site\.mjs$)/;

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (exclDir.test(full) || exclFile.test(e.name)) continue;
    if (e.isDirectory()) walk(full, out);
    else if (e.isFile()) out.push(full);
  }
  return out;
}

const blobSha = buf => crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');

async function gh(method, url, body) {
  for (let i = 0; i < 5; i++) {
    const res = await fetch(url.startsWith('http') ? url : API + url, {
      method,
      headers: body ? { ...H, 'Content-Type': 'application/json' } : H,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) return res.status === 204 ? null : res.json();
    const text = await res.text();
    if (res.status === 404) return null;
    if ((res.status >= 500 || res.status === 403 || res.status === 429) && i < 4) {
      await new Promise(r => setTimeout(r, 1500 * (i + 1)));
      continue;
    }
    throw new Error(`${method} ${url} -> ${res.status} ${text.slice(0, 300)}`);
  }
}

async function pool(items, limit, worker) {
  let idx = 0, done = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const i = idx++;
      await worker(items[i], i);
      done++;
      if (done % 100 === 0) console.log(`  blob ${done}/${items.length}`);
    }
  });
  await Promise.all(runners);
}

const files = walk(ROOT_DIR);
const rel = f => path.relative(ROOT_DIR, f).split(path.sep).join('/');
console.log(`本地文件 ${files.length} 个`);

const ref = await gh('GET', `/repos/${OWNER}/${REPO}/git/ref/heads/${BRANCH}`);
const remote = new Map();
let headSha = null, baseTree = null;
if (ref) {
  headSha = ref.object.sha;
  const commit = await gh('GET', `/repos/${OWNER}/${REPO}/git/commits/${headSha}`);
  baseTree = commit.tree.sha;
  const tree = await gh('GET', `/repos/${OWNER}/${REPO}/git/trees/${baseTree}?recursive=1`);
  for (const t of tree.tree) if (t.type === 'blob') remote.set(t.path, t.sha);
}
console.log(`远端 blob ${remote.size} 个，HEAD ${headSha ? headSha.slice(0, 8) : '(空仓库)'}`);

const changed = [], unchanged = [], localSet = new Set();
for (const f of files) {
  const r = rel(f);
  localSet.add(r);
  const buf = fs.readFileSync(f);
  const sha = blobSha(buf);
  if (remote.get(r) === sha) { unchanged.push([r, sha]); continue; }
  changed.push([r, buf, sha]);
}
const deleted = [...remote.keys()].filter(p => !localSet.has(p) && p !== '.nojekyll');
console.log(`需上传 ${changed.length}，未变 ${unchanged.length}，需删除 ${deleted.length}`);
if (DRY) { changed.slice(0, 50).forEach(c => console.log('  +', c[0])); process.exit(0); }
if (!changed.length && !deleted.length) { console.log('内容无变化'); process.exit(0); }

const uploaded = new Map();
await pool(changed, 8, async ([r, buf]) => {
  const res = await gh('POST', `/repos/${OWNER}/${REPO}/git/blobs`, { content: buf.toString('base64'), encoding: 'base64' });
  uploaded.set(r, res.sha);
});

const entries = [];
for (const [r, sha] of unchanged) entries.push({ path: r, mode: '100644', type: 'blob', sha });
for (const [r] of changed) entries.push({ path: r, mode: '100644', type: 'blob', sha: uploaded.get(r) });
for (const r of deleted) entries.push({ path: r, mode: '100644', type: 'blob', sha: null });

console.log(`建立 tree（${entries.length} 项）...`);
const tree = await gh('POST', `/repos/${OWNER}/${REPO}/git/trees`, { base_tree: baseTree || undefined, tree: entries });
const stamp = new Date().toISOString().replace('T', ' ').slice(0, 16);
const msg = `sync: 游戏最新内容 ${stamp}（+${changed.length}/-${deleted.length}）`;
const commit = await gh('POST', `/repos/${OWNER}/${REPO}/git/commits`, {
  message: msg, tree: tree.sha, parents: headSha ? [headSha] : [],
});
if (headSha) await gh('PATCH', `/repos/${OWNER}/${REPO}/git/refs/heads/${BRANCH}`, { sha: commit.sha, force: false });
else await gh('POST', `/repos/${OWNER}/${REPO}/git/refs`, { ref: `refs/heads/${BRANCH}`, sha: commit.sha });
console.log(`完成 commit ${commit.sha.slice(0, 8)}  ${msg}`);
