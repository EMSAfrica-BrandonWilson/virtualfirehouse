const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');

const root = path.resolve(__dirname, '..', 'supabase', 'functions');
const functions = [
  { name: 'delete-station', method: 'POST', body: { stationId: 'synthetic' }, admin: false },
  { name: 'admin-delete-all-users', method: 'DELETE', body: { confirm_deletion: 'DELETE_ALL_USERS_CONFIRMED' }, admin: true },
  { name: 'create-admin-user', method: 'POST', body: { email: 'synthetic@example.invalid', password: 'synthetic' }, admin: true },
];

for (const spec of functions) {
  test(`${spec.name} authorizes before privileged operations`, async () => {
    let handler, role, operations, authStatus, roleStatus, config;
    const env = { get: name => name === 'SUPABASE_URL' ? (config ? 'https://local.example.invalid' : '') : 'synthetic-key' };
    const mockFetch = async input => {
      const url = String(input);
      if (url.endsWith('/auth/v1/user')) {
        return authStatus === 200
          ? Response.json({ id: 'eacb8b21-4f82-47a3-b7d8-6c77e9c70401' })
          : Response.json({}, { status: authStatus });
      }
      if (url.includes('/user_roles?')) {
        return roleStatus === 200
          ? Response.json((Array.isArray(role) ? role : [role]).map(role_name => ({ role_name })))
          : Response.json({}, { status: roleStatus });
      }
      operations++;
      if (url.includes('/auth/v1/admin/users')) return Response.json({ users: [] });
      return Response.json([]);
    };
    const context = vm.createContext({
      Request, Response, Headers, URL, AbortSignal, Date, JSON,
      crypto: require('node:crypto').webcrypto, fetch: mockFetch,
      Deno: { serve: fn => { handler = fn; }, env },
      console: { log() {}, warn() {}, error() {} },
    });
    const modules = new Map();
    function load(file) {
      if (modules.has(file)) return modules.get(file).exports;
      const source = fs.readFileSync(file, 'utf8').replace(
        /^import\s+\{\s*createClient\s*\}\s+from\s+['"]https:[^'"\n]+['"];?\s*$/m,
        "import { createClient } from 'synthetic-client';",
      );
      const compiled = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      }).outputText;
      const module = { exports: {} };
      modules.set(file, module);
      const requireModule = id => id === 'synthetic-client'
        ? { createClient: () => ({ from: () => ({ delete: () => ({ eq: async () => { operations++; return { error: null }; } }) }) }) }
        : load(path.resolve(path.dirname(file), id));
      vm.runInContext(`(function(exports, require, module) { ${compiled}\n})`, context)(module.exports, requireModule, module);
      return module.exports;
    }
    load(path.join(root, spec.name, 'index.ts'));
    assert.equal(typeof handler, 'function');

    async function invoke(roles, { authorization = true, auth = 200, rolesStatus = 200, configured = true, body = spec.body } = {}) {
      role = roles; authStatus = auth; roleStatus = rolesStatus; config = configured; operations = 0;
      const headers = { 'content-type': 'application/json' };
      if (authorization) headers.authorization = 'Bearer synthetic';
      const response = await handler(new Request('https://local.example.invalid/function', {
        method: spec.method, headers, body: JSON.stringify(body),
      }));
      return { status: response.status, operations };
    }

    for (const [label, options, status] of [
      ['anonymous', { authorization: false }, 401],
      ['invalid session', { auth: 401 }, 401],
      ['auth unavailable', { auth: 503 }, 503],
      ['roles unavailable', { rolesStatus: 503 }, 503],
      ['missing config', { configured: false }, 503],
    ]) {
      const result = await invoke('user', options);
      assert.equal(result.status, status, label);
      assert.equal(result.operations, 0, label);
    }
    for (const denied of ['pending', 'guest', 'unknown', ...(spec.admin ? ['user', 'administrator'] : [])]) {
      const result = await invoke(denied, { body: {} });
      assert.equal(result.status, 403, denied);
      assert.equal(result.operations, 0, denied);
    }
    const conflicting = await invoke(['user', 'guest']);
    assert.equal(conflicting.status, 403);
    assert.equal(conflicting.operations, 0);
    const missing = await invoke([]);
    assert.equal(missing.status, spec.admin ? 403 : 200);
    assert.equal(missing.operations > 0, !spec.admin);
    for (const allowed of spec.admin ? ['system_admin'] : ['user', 'administrator', 'system_admin']) {
      const result = await invoke(allowed);
      assert.equal(result.status, 200, allowed);
      assert.ok(result.operations > 0, allowed);
    }
  });
}
