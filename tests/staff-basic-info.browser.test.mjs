import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createServer, normalizePath } from 'vite';

const exec = promisify(execFile);
const browser = [process.env.BROWSER_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(path => path && existsSync(path));

test('staff basic information defaults and navigation', { skip: !browser, timeout: 90000 }, async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'virtualfirehouse-staff-basic-'));
  const server = await createServer({
    configFile: false,
    cacheDir: join(workspace, 'vite-cache'),
    esbuild: { jsx: 'automatic' },
    optimizeDeps: { noDiscovery: true, include: ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom/client', 'styled-components'] },
    server: { host: '127.0.0.1', port: 0 },
    plugins: [{
      name: 'staff-basic-test-mocks',
      enforce: 'pre',
      resolveId(source, importer) {
        if (!importer) return;
        const path = normalizePath(importer);
        if (/\/src\/pages\/Admin\/Register\/Staff\/StaffBasicInfo\.tsx$/.test(path)) {
          if (source === '../../../../lib/supabase') return '\0staff-basic-db';
          if (source === '../../../../hooks/usePageImage') return '\0staff-basic-image';
        }
        if (/\/src\/components\/UI\/StaffOptionsModal\.tsx$/.test(path) && source === '../../lib/supabase') return '\0staff-basic-db';
        if (/\/src\/components\/Layout\/MainMaster\.tsx$/.test(path)) {
          if (source === '../DevExpressSplitter') return '\0staff-basic-splitter';
          if (source === '../UI/EnhancedRightPane') return '\0staff-basic-right';
          if (source === '../../contexts/UIContext') return '\0staff-basic-ui';
          if (source === '../../hooks/useSystemAdminAccess') return '\0staff-basic-admin';
          if (source === '../../hooks/useUserFireStations') return '\0staff-basic-stations';
          if (source === '../../hooks/useUserFireStationMenuItems') return '\0staff-basic-menu';
        }
        if ((/\/src\/pages\/Admin\/Register\/Staff\/StaffBasicInfo\.tsx$/.test(path) || /\/src\/components\/Layout\/MainMaster\.tsx$/.test(path)) && source === 'react-router-dom') return '\0staff-basic-router';
      },
      load(id) {
        if (id === '\0staff-basic-image') return 'export const usePageImage = () => ({ imageUrl: null, loading: false });';
        if (id === '\0staff-basic-splitter') return 'import React from "react"; export const DevExpressSplitter = ({ children }) => React.createElement("div", null, children);';
        if (id === '\0staff-basic-right') return 'export const EnhancedRightPane = () => null;';
        if (id === '\0staff-basic-ui') return 'export const useUI = () => ({ isAccessDeniedPage: false });';
        if (id === '\0staff-basic-admin') return 'export const useSystemAdminAccess = () => ({ allowed: true });';
        if (id === '\0staff-basic-stations') return 'export const useUserFireStations = () => ({ fireStations: [] });';
        if (id === '\0staff-basic-menu') return 'export const useUserFireStationMenuItems = () => ({ menuItems: [] });';
        if (id === '\0staff-basic-router') return 'export const useNavigate = () => path => { window.lastNavigation = path; }; export const useLocation = () => ({ pathname: "/admin/register/staff/basic-info", key: "test" });';
        if (id === '\0staff-basic-db') return `
          window.shifts = [{ id: 1, shift_name: 'Blue Shift', active: true }];
          export const supabase = { from(table) {
            const isShifts = table === '02_admin_register_fd2_operational_shifts';
            let action, values, id, counting = false;
            const query = {
              select(_columns, options) { counting = !!options?.head; return this }, order() { return this }, limit() { return this },
              eq(_column, value) { id = value; return this },
              insert(rows) { action = 'insert'; values = rows[0]; return this },
              update(row) { action = 'update'; values = row; return this },
              delete() { action = 'delete'; return this },
              single() { return isShifts ? this.then(result => result) : Promise.resolve({ data: { staff_id: 123, employee_number: '1234', nationality: window.testNationality }, error: null }); },
              then(resolve, reject) {
                if (isShifts) {
                  if (action === 'insert') window.shifts = [...window.shifts, { ...values, id: 2 }];
                  if (action === 'update') window.shifts = window.shifts.map(shift => shift.id === id ? { ...shift, ...values } : shift);
                  if (action === 'delete') window.shifts = window.shifts.filter(shift => shift.id !== id);
                }
                return Promise.resolve({ data: isShifts ? window.shifts : [], count: counting ? (id === 1 ? 3 : 0) : null, error: null }).then(resolve, reject);
              }
            };
            return query;
          } };
        `;
      },
      configureServer(vite) {
        vite.middlewares.use('/__staff-basic-test', (_request, response) => {
          response.setHeader('Content-Type', 'text/html');
          response.end('<!doctype html><html><body><div id="root"></div><script>window.addEventListener("error", e => { document.body.dataset.result = "fail"; document.body.dataset.error = e.message; });</script><script type="module" src="/tests/staff-basic-info-browser.jsx"></script></body></html>');
        });
      }
    }]
  });
  try {
    await server.listen();
    const { stdout } = await exec(browser, [
      '--headless', '--disable-gpu', '--no-sandbox', '--no-first-run', '--disable-extensions',
      `--user-data-dir=${join(workspace, 'browser')}`, '--virtual-time-budget=20000', '--dump-dom',
      `http://127.0.0.1:${server.httpServer.address().port}/__staff-basic-test`
    ], { timeout: 70000, maxBuffer: 2 * 1024 * 1024 });
    assert.match(stdout, /data-result="pass"/, `Browser regression failed:\n${stdout}`);
  } finally {
    await server.close();
    await rm(workspace, { recursive: true, force: true });
  }
});
