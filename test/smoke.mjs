import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 启动冒烟测试：真实起一个窗口，确认 preload 注入、渲染层初始化、启动页淡出都正常。
// 用法：node test/smoke.mjs [--exe <打包后的 exe>]
// 全程有超时，失败必定以非零码退出，不会挂着。

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exeArg = process.argv.indexOf('--exe');
const packagedExe = exeArg !== -1 ? path.resolve(process.argv[exeArg + 1]) : null;

let child = null;
let userDataDir = null;
let stderr = '';
let finished = false;

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function killTree(process_) {
  if (!process_ || process_.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(process_.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try { process.kill(-process_.pid, 'SIGKILL'); } catch { process_.kill('SIGKILL'); }
  }
}

function removeDir(dir) {
  if (!dir) return;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      return;
    } catch {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    }
  }
}

function fail(message) {
  finished = true;
  console.error(`FAIL ${message}`);
  if (stderr.trim()) console.error('主进程输出:\n' + stderr.trim());
  killTree(child);
  removeDir(userDataDir);
  process.exit(1);
}

setTimeout(() => fail('冒烟测试超时'), 45000);

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function fetchJson(url) {
  return new Promise(resolve => {
    const req = http.get(url, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch { resolve(null); }
      });
    });
    req.on('error', () => resolve(null));
    req.setTimeout(1500, () => req.destroy());
  });
}

async function waitForPage(port, deadline) {
  while (Date.now() < deadline) {
    const targets = await fetchJson(`http://127.0.0.1:${port}/json/list`);
    const page = Array.isArray(targets)
      ? targets.find(target => target.type === 'page' && /renderer\/(index|app)\.html$/.test(target.url))
      : null;
    if (page) return page;
    await delay(300);
  }
  return null;
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label}超时`)), ms)),
  ]);
}

const port = await freePort();
userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpcl-smoke-'));
const electronDir = path.join(root, 'node_modules', 'electron', 'dist');
const exe = packagedExe || (process.platform === 'win32'
  ? path.join(electronDir, 'electron.exe')
  : path.join(electronDir, 'electron'));
const args = [];
if (!packagedExe) args.push(path.join(root, 'dist'));
args.push(`--user-data-dir=${userDataDir}`, `--remote-debugging-port=${port}`, '--disable-gpu');

if (!fs.existsSync(exe)) fail(`找不到可执行文件: ${exe}`);

child = spawn(exe, args, {
  detached: process.platform !== 'win32',
  stdio: ['ignore', 'pipe', 'pipe'],
});
child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-4000); });
child.on('exit', code => {
  if (finished) return;
  stderr += `\n[进程退出码 ${code}]`;
  fail('启动器在冒烟检查完成前退出');
});

console.log('启动器已启动，等待窗口...');
const page = await waitForPage(port, Date.now() + 20000);
if (!page) fail('窗口没有在 20 秒内打开');
console.log('窗口已打开，检查渲染层...');

const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
const exceptions = [];
const consoleErrors = [];
let nextId = 0;
let closed = false;
let rejectOpen = () => {};

function fatalReason() {
  const text = [...exceptions, ...consoleErrors].join('\n');
  if (/Unable to load preload script|module not found: \.\/|reading 'initialI18n'/.test(text)) {
    return 'preload 没有加载成功';
  }
  return '';
}

function cdp(method, params = {}, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`${method} 超时`));
    }, timeoutMs);
    pending.set(id, {
      resolve: value => { clearTimeout(timer); resolve(value); },
      reject: error => { clearTimeout(timer); reject(error); },
    });
    try {
      ws.send(JSON.stringify({ id, method, params }));
    } catch (error) {
      clearTimeout(timer);
      pending.delete(id);
      reject(error);
    }
  });
}

ws.onmessage = event => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve } = pending.get(message.id);
    pending.delete(message.id);
    resolve(message.result);
    return;
  }
  if (message.method === 'Runtime.exceptionThrown') {
    const details = message.params.exceptionDetails;
    exceptions.push(details.exception?.description || details.text);
  }
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    consoleErrors.push(message.params.args.map(arg => arg.value || arg.description || '').join(' '));
  }
};

ws.onclose = () => {
  closed = true;
  rejectOpen(new Error('调试连接已断开'));
  for (const { reject } of pending.values()) reject(new Error('调试连接已断开'));
  pending.clear();
};

try {
  await withTimeout(new Promise((resolve, reject) => {
    rejectOpen = reject;
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('无法连上渲染进程调试端口'));
  }), 10000, '连接调试端口');
  await cdp('Runtime.enable');
} catch (error) {
  fail(error.message);
}

const snapshotExpression = `(() => ({
  gpcl: typeof window.gpcl,
  splash: !!document.getElementById('boot-splash'),
  dictionaryKeys: window.gpcl?.initialI18n?.dictionary
    ? Object.keys(window.gpcl.initialI18n.dictionary).length
    : 0,
  locale: window.gpcl?.initialI18n?.locale || ''
}))()`;

const snapshotDeadline = Date.now() + 10000;
let snapshot = null;
let fatal = '';
while (Date.now() < snapshotDeadline && !closed) {
  fatal = fatalReason();
  if (fatal) break;
  const result = await cdp('Runtime.evaluate', {
    expression: snapshotExpression,
    returnByValue: true,
  }).catch(() => null);
  snapshot = result?.result?.value || null;
  if (snapshot && snapshot.gpcl === 'object' && !snapshot.splash && snapshot.dictionaryKeys > 0) break;
  await delay(300);
}

finished = true;
killTree(child);
ws.close();

const checks = [
  ['preload 已注入 window.gpcl', snapshot?.gpcl === 'object'],
  ['启动页已淡出', snapshot?.splash === false],
  [`语言包已注入（${snapshot?.locale || '-'}，${snapshot?.dictionaryKeys || 0} 条）`, (snapshot?.dictionaryKeys || 0) > 0],
  ['渲染层没有未捕获异常', exceptions.length === 0],
];

let failed = false;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed = true;
}

if (failed) {
  if (fatal) console.error('致命错误: ' + fatal);
  console.error('快照:', JSON.stringify(snapshot));
  if (exceptions.length) console.error('异常:\n' + exceptions.slice(0, 5).join('\n'));
  if (!exceptions.length && consoleErrors.length) {
    console.error('控制台错误:\n' + consoleErrors.slice(0, 5).join('\n'));
  }
}

removeDir(userDataDir);
process.exit(failed ? 1 : 0);
