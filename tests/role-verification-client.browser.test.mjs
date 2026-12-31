import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createServer } from 'vite';

const exec = promisify(execFile);
const browser = [process.env.BROWSER_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(path => path && existsSync(path));

test('role verification uses the supplied token when shared auth session lookup stalls', { skip: !browser, timeout: 90000 }, async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'virtualfirehouse-role-client-'));
  const server = await createServer({
    configFile: false,
    cacheDir: join(workspace, 'vite-cache'),
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://example.supabase.co'),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('test-public-key'),
      __VITE_SUPABASE_URL__: JSON.stringify('https://example.supabase.co'),
      __VITE_SUPABASE_ANON_KEY__: JSON.stringify('test-public-key')
    },
    optimizeDeps: { noDiscovery: true, include: ['@supabase/supabase-js'] },
    server: { host: '127.0.0.1', port: 0 },
    plugins: [{
      name: 'role-client-test-page',
      configureServer(vite) {
        vite.middlewares.use('/__role-client-test', (_request, response) => {
          response.setHeader('Content-Type', 'text/html');
          response.end('<!doctype html><html><body><script>window.__VITE_SUPABASE_URL__ = "https://example.supabase.co"; window.__VITE_SUPABASE_ANON_KEY__ = "test-public-key"; window.addEventListener("error", e => { document.body.dataset.result = "fail"; document.body.dataset.error = e.message; });</script><script type="module" src="/tests/role-verification-client-browser.js"></script></body></html>');
        });
      }
    }]
  });
  try {
    await server.listen();
    const { stdout } = await exec(browser, [
      '--headless', '--disable-gpu', '--no-sandbox', '--no-first-run', '--disable-extensions',
      `--user-data-dir=${join(workspace, 'browser')}`, '--virtual-time-budget=5000', '--dump-dom',
      `http://127.0.0.1:${server.httpServer.address().port}/__role-client-test`
    ], { timeout: 70000, maxBuffer: 2 * 1024 * 1024 });
    assert.match(stdout, /data-result="pass"/, `Browser regression failed:\n${stdout}`);
  } finally {
    await server.close();
    await rm(workspace, { recursive: true, force: true });
  }
});
