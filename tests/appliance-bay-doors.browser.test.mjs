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

test('appliance bay checklist displays current time and eligible ranked staff', { skip: !browser, timeout: 90000 }, async () => {
  const workspace = await mkdtemp(join(process.cwd(), '.appliance-bay-doors-test-'));
  const server = await createServer({
    configFile: false, cacheDir: join(workspace, 'vite-cache'), esbuild: { jsx: 'automatic' },
    optimizeDeps: { noDiscovery: true, include: ['react', 'react/jsx-dev-runtime', 'react-dom/client', 'react-router-dom', 'styled-components'] },
    server: { host: '127.0.0.1', port: 0 },
    plugins: [{
      name: 'appliance-checklist-mocks', enforce: 'pre',
      resolveId(source, importer) {
        if (!importer || !/\/src\/pages\/Control\/Checklists\/ApplianceBayDoors\.tsx$/.test(normalizePath(importer))) return;
        if (source === '../../../lib/supabase') return '\0checklist-db';
        if (source === '../../../hooks/useAccountRole') return '\0checklist-role';
        if (source === '../../../contexts/AuthContext') return '\0checklist-auth';
      },
      load(id) {
        if (id === '\0checklist-auth') return 'export const useAuth = () => ({ userProfile: { display_name: "Print User" } });';
        if (id === '\0checklist-role') return 'export const useAccountRole = () => ({ userId: "user-1", role: window.checklistRole || "administrator", loading: false, error: null, refreshing: false });';
        if (id === '\0checklist-db') return `
          const data = {
            'appliance_bay_door_checklists': [
              { id: 'one', completed_at: '2026-12-27T07:15:00Z', station_name: 'Station A', completed_by_name: 'Person A', check_type: 'daily', results: [{ label: 'Door works', checked: true, reason: null }] },
              { id: 'three', completed_at: '2026-12-29T06:15:00Z', station_name: 'Station C', completed_by_name: 'Person C', check_type: 'monthly', results: [{ label: 'Door works', checked: true, reason: null }, { label: 'Safety sensors', checked: false, reason: 'Sensor damaged' }] },
              { id: 'two', completed_at: '2026-12-28T07:15:00Z', station_name: 'Station B', completed_by_name: 'Person B', check_type: 'daily', results: [{ label: 'Door works', checked: true, reason: null }] }
            ],
            'ecc_communications_checklists': [
              { id: 'radio', checklist_kind: 'portable_radios', completed_at: '2026-12-29T06:15:00Z', station_name: 'Radio Station', completed_by_name: 'Operator R', check_type: 'weekly', results: [{ label: 'Radio transmission', checked: false, reason: 'Repair required' }] },
              { id: 'telephone', checklist_kind: 'telephones', completed_at: '2026-12-28T06:15:00Z', station_name: 'Telephone Station', completed_by_name: 'Operator T', check_type: 'monthly', results: [{ label: 'Dial tone', checked: true, reason: null }] }
            ],
            '02_admin_register_fd1_departments': [{ id: 1, is_default: true }, { id: 2, is_default: false }],
            '02_admin_register_fd3_stations': [{ id: 10, department_id: 1, fire_station_name: 'Station One' }],
            '02_admin_staff_9_ranks': [
              { id: 101, name: 'Fire Alarm Room Operator', code: 'FARO' },
              { id: 102, name: 'Supervisor: Fire Alarm Room Operator', code: 'S-FARO' },
              { id: 103, name: 'Fire Alarm Room Operator', code: 'ARO' }
            ],
            '02_admin_staff_1_registration': [
              { staff_id: 1, first_name: 'Alex', last_name: 'Test', rank_id: 101, fire_dept_id: 1 },
              { staff_id: 2, first_name: 'Sam', last_name: 'Test', rank_id: 102, fire_dept_id: 1 },
              { staff_id: 3, first_name: 'Other', last_name: 'Rank', rank_id: 103, fire_dept_id: 1 },
              { staff_id: 4, first_name: 'Other', last_name: 'Department', rank_id: 101, fire_dept_id: 2 }
            ]
          };
          export const isSupabaseFallback = false;
          export const supabase = { from(table) {
            const filters = []; const orders = []; let payload; let start = 0; let end = Infinity;
            const q = {
              select() { return this }, order(key, options) { orders.push([key, options?.ascending !== false]); return this }, limit() { return this },
              eq(key, value) { filters.push(row => row[key] === value); return this },
              in(key, values) { filters.push(row => values.includes(row[key])); return this },
              range(first, last) { start = first; end = last; return this },
              insert(value) { payload = value; return this },
              single() {
                if (!payload) {
                  if (window.failDetailLoad) return Promise.resolve({ data: null, error: { message: 'Detail unavailable' } });
                  return Promise.resolve({ data: data[table].find(row => filters.every(filter => filter(row))) || null, error: null });
                }
                window.savedChecklist = payload;
                const row = { id: 'new', checklist_kind: payload.checklist_kind, completed_at: '2026-12-29T07:15:00Z', station_name: payload.station_name, completed_by_name: payload.completed_by_name, check_type: payload.check_type, results: payload.results };
                data[table].push(row);
                return Promise.resolve({ data: { completed_at: row.completed_at }, error: null });
              },
              then(resolve, reject) {
                if (table === 'appliance_bay_door_checklists' && window.failSavedLoad) return Promise.resolve({ data: null, error: { message: 'Test database error' } }).then(resolve, reject);
                let rows = data[table] || [];
                if (table === 'appliance_bay_door_checklists' && window.emptySaved) rows = [];
                if (table === 'appliance_bay_door_checklists' && window.manySaved) {
                  window.savedRanges = [...(window.savedRanges || []), start];
                  rows = Array.from({ length: 1001 }, (_, index) => ({ id: String(index).padStart(4, '0'), completed_at: '2026-12-29T06:15:00Z', station_name: 'Station ' + index, completed_by_name: 'Person' }));
                }
                if (table === '02_admin_staff_1_registration' && window.excludeSupervisor) rows = rows.filter(row => row.staff_id !== 2);
                rows = rows.filter(row => filters.every(filter => filter(row))).sort((a, b) => {
                  for (const [key, ascending] of orders) {
                    const comparison = String(a[key]).localeCompare(String(b[key]));
                    if (comparison) return ascending ? comparison : -comparison;
                  }
                  return 0;
                }).slice(start, end + 1);
                return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
              }
            };
            return q;
          } };
        `;
      },
      configureServer(vite) {
        vite.middlewares.use('/__appliance_checklist', (_req, res) => {
          res.setHeader('Content-Type', 'text/html');
          res.end('<!doctype html><html><body><div id="root"></div><script>window.addEventListener("error", e => { document.body.dataset.result = "fail"; document.body.dataset.error = e.message; });</script><script type="module" src="/tests/appliance-bay-doors-browser.jsx"></script></body></html>');
        });
      }
    }]
  });
  try {
    await server.listen();
    const { stdout } = await exec(browser, ['--headless', '--disable-gpu', '--no-sandbox', '--no-first-run', '--disable-extensions', '--window-size=1280,900', `--user-data-dir=${join(workspace, 'browser')}`, '--virtual-time-budget=30000', '--dump-dom', `http://127.0.0.1:${server.httpServer.address().port}/__appliance_checklist`], { timeout: 70000, maxBuffer: 2 * 1024 * 1024 });
    assert.match(stdout, /data-result="pass"/, `Browser regression failed:\n${stdout}`);
  } finally {
    await server.close();
    await rm(workspace, { recursive: true, force: true });
  }
});
