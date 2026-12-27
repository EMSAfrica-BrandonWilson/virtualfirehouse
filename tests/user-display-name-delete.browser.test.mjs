import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createServer, normalizePath } from 'vite';

const exec = promisify(execFile);
const browser = [process.env.BROWSER_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].find(path => path && existsSync(path));

test('delete all users requires both confirmations and an authenticated session', { skip: !browser, timeout: 90000 }, async () => {
  const workspace = await mkdtemp(join(process.cwd(), '.user-display-delete-test-'));
  const server = await createServer({
    configFile: false, cacheDir: join(workspace, 'vite-cache'), esbuild: { jsx: 'automatic' },
    optimizeDeps: { noDiscovery: true, include: ['react', 'react/jsx-dev-runtime', 'react-dom/client', 'styled-components'] },
    server: { host: '127.0.0.1', port: 0 },
    plugins: [{
      name: 'user-display-delete-mocks', enforce: 'pre',
      resolveId(source, importer) {
        if (importer && /\/src\/components\/Admin\/UserDisplayNameManager\.tsx$/.test(normalizePath(importer))) {
          if (source === '../../lib/supabase') return '\0user-display-delete-db';
          if (source === '../../lib/utils') return '\0user-display-delete-utils';
        }
      },
      load(id) {
        if (id === '\0user-display-delete-utils') return 'export const formatDateOnly = value => value;';
        if (id === '\0user-display-delete-db') return `
          export const supabase = {
            auth: { async getSession() { window.sessionChecks++; return window.mockSession; } },
            functions: { async invoke(name, options) {
              window.invocations.push({ name, options });
              return window.mockInvocation;
            } }
          };
        `;
      },
      configureServer(vite) {
        vite.middlewares.use('/__user_display_delete', (_req, res) => {
          res.setHeader('Content-Type', 'text/html');
          res.end('<!doctype html><html><body><div id="root"></div><script type="module" src="/tests/user-display-name-delete-browser.jsx"></script></body></html>');
        });
      }
    }]
  });
  try {
    await server.listen();
    const { stdout } = await exec(browser, ['--headless', '--disable-gpu', '--no-sandbox', '--no-first-run', '--disable-extensions', `--user-data-dir=${join(workspace, 'browser')}`, '--virtual-time-budget=30000', '--dump-dom', `http://127.0.0.1:${server.httpServer.address().port}/__user_display_delete`], { timeout: 70000, maxBuffer: 2 * 1024 * 1024 });
    assert.match(stdout, /data-result="pass"/, `Browser regression failed:\n${stdout}`);
  } finally {
    await server.close();
    await rm(workspace, { recursive: true, force: true });
  }
});
