const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');

const root = path.resolve(__dirname, '..', 'supabase', 'functions');
const userId = 'eacb8b21-4f82-47a3-b7d8-6c77e9c70401';
const secretKey = 'synthetic-replacement-key';

function makeHarness() {
  let handler;
  let role = 'pending';
  let businessRequests = 0;
  let mutations = 0;
  let clientKey = '';
  let keyUsed = false;
  let keyBearerUsed = false;
  let clientBusinessRequests = 0;
  const writtenRows = [];
  const vehicle = {
    id: 8,
    call_sign_id: 1,
    vehicle_type_id: 2,
    vehicle_make_id: 3,
    vehicle_model: 'Synthetic pumper',
    model_year: 2020,
    registration_plate_number: 'SYN-123',
    mms_number: 'SYN-MMS',
    gate_pass_number: 'SYN-GATE',
  };

  const mockFetch = async (input, init) => {
    const url = new URL(String(input));
    const requestHeaders = new Headers(init?.headers);
    if (requestHeaders.get('apikey') === secretKey) keyUsed = true;
    if (requestHeaders.get('authorization') === `Bearer ${secretKey}`) keyBearerUsed = true;
    if (url.pathname.endsWith('/auth/v1/user')) return Response.json({ id: userId });
    if (url.pathname.endsWith('/rest/v1/user_roles')) {
      const roles = Array.isArray(role) ? role : role ? [role] : [];
      return Response.json(roles.map(role_name => ({ role_name })));
    }

    businessRequests++;
    if (url.pathname.endsWith('/rest/v1/vehicles') && init?.method === 'POST') {
      mutations++;
      writtenRows.push(JSON.parse(init.body));
      return Response.json([{ id: 99, ...JSON.parse(init.body) }]);
    }
    if (url.pathname.endsWith('/rest/v1/vehicles')) return Response.json([vehicle]);
    if (url.pathname.endsWith('/rest/v1/call_signs')) return Response.json([{ id: 1, name: 'Engine 1' }]);
    if (url.pathname.endsWith('/rest/v1/vehicle_types')) return Response.json([{ id: 2, name: 'Pumper' }]);
    if (url.pathname.endsWith('/rest/v1/vehicle_makes')) return Response.json([{ id: 3, name: 'Synthetic' }]);
    if (url.pathname.endsWith('/rest/v1/vehicle_assignments') && init?.method === 'POST') {
      mutations++;
      writtenRows.push(JSON.parse(init.body));
      return Response.json([{ id: 101, ...JSON.parse(init.body) }]);
    }
    if (url.pathname.endsWith('/rest/v1/vehicle_assignments')) return Response.json([]);
    throw new Error(`Unexpected mocked request: ${url.pathname}`);
  };

  function createClient(_url, key) {
    clientKey = key;
    if (key === secretKey) keyUsed = true;
    return {
      auth: { getUser: async () => ({ data: { user: { id: userId } }, error: null }) },
      from(table) {
        const query = { table, operation: 'select', columns: '', payload: null };
        const builder = {
          select(columns = '') { query.columns = columns; return builder; },
          eq() { return builder; },
          order() { return builder; },
          insert(payload) { query.operation = 'insert'; query.payload = payload; mutations++; writtenRows.push(payload); return builder; },
          update(payload) { query.operation = 'update'; query.payload = payload; mutations++; writtenRows.push(payload); return builder; },
          single() {
            clientBusinessRequests++;
            if (query.operation === 'select' && query.columns === 'id') {
              return Promise.resolve({ data: null, error: { code: 'PGRST116' } });
            }
            return Promise.resolve({ data: { id: 102, ...query.payload }, error: null });
          },
          then(resolve, reject) {
            clientBusinessRequests++;
            return Promise.resolve({ data: [], error: null }).then(resolve, reject);
          },
        };
        return builder;
      },
    };
  }

  const context = vm.createContext({
    Request, Response, Headers, URL, AbortSignal, Date, JSON,
    fetch: mockFetch,
    Deno: {
      serve: fn => { handler = fn; },
      env: { get: name => name === 'SUPABASE_URL' ? 'https://local.example.invalid'
        : name === 'SUPABASE_SECRET_KEYS' ? JSON.stringify({ default: secretKey }) : undefined },
    },
    console: { log() {}, warn() {}, error() {} },
  });
  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file).exports;
    const source = fs.readFileSync(file, 'utf8')
      .replace(/^import\s+\{\s*serve\s*\}\s+from\s+['"]https:[^'"\n]+['"];?\s*$/m, "import { serve } from 'synthetic-server';")
      .replace(/^import\s+\{\s*createClient\s*\}\s+from\s+['"]https:[^'"\n]+['"];?\s*$/m, "import { createClient } from 'synthetic-client';");
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    modules.set(file, module);
    const requireModule = id => {
      if (id === 'synthetic-server') return { serve: fn => { handler = fn; } };
      if (id === 'synthetic-client') return { createClient };
      return load(path.resolve(path.dirname(file), id));
    };
    vm.runInContext(`(function(exports, require, module) { ${compiled}\n})`, context)(module.exports, requireModule, module);
    return module.exports;
  }

  function resetCounters() {
    businessRequests = 0;
    clientBusinessRequests = 0;
    mutations = 0;
    keyUsed = false;
    keyBearerUsed = false;
    writtenRows.length = 0;
  }
  async function invoke(method, body, { authorization = true, dateQuery = false } = {}) {
    const headers = { 'content-type': 'application/json' };
    if (authorization) headers.authorization = 'Bearer synthetic-user-token';
    const request = new Request(`https://local.example.invalid/function${dateQuery ? '?date=2026-01-01' : ''}`, {
      method, headers,
      ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
    });
    return handler(request);
  }
  return {
    load, invoke, resetCounters, setRole: value => { role = value; },
    counters: () => ({ businessRequests, clientBusinessRequests, mutations }),
    writtenRows, getClientKey: () => clientKey, getKeyUsed: () => keyUsed,
    getKeyBearerUsed: () => keyBearerUsed,
  };
}

for (const spec of [
  { name: 'vehicle-crud', read: () => ['GET', undefined, {}], write: () => ['POST', { action: 'create', vehicleData: { veh_call_sign: 'Engine 1' } }, {}] },
  { name: 'vehicle-assignments-crud', read: () => ['POST', { action: 'get', date: '2026-01-01' }, {}], write: () => ['POST', { action: 'save', date: '2026-01-01', assignments: [{ vehicle_id: 8, call_sign: 'Engine 1', station_assignment: 'Station A' }] }, {}] },
  { name: 'vehicle-station-assignments-crud', read: () => ['GET', undefined, { dateQuery: true }], write: () => ['POST', { action: 'save', date: '2026-01-01', assignments: [{ vehicle_id: 8, call_sign: 'Engine 1', station_assignment: 'Station A' }] }, {}] },
]) {
  test(`${spec.name} denies pending/guest sensitive access and preserves authorized behavior`, async () => {
    const harness = makeHarness();
    harness.load(path.join(root, spec.name, 'index.ts'));
    assert.equal(typeof harness.invoke, 'function');

    for (const deniedRole of ['pending', 'guest']) {
      harness.setRole(deniedRole);
      harness.resetCounters();
      const [method, body, options] = spec.read();
      const response = await harness.invoke(method, body, options);
      assert.equal(response.status, 403, `${deniedRole} read`);
      assert.deepEqual(harness.counters(), { businessRequests: 0, clientBusinessRequests: 0, mutations: 0 });

      harness.resetCounters();
      const [writeMethod, writeBody, writeOptions] = spec.write();
      const writeResponse = await harness.invoke(writeMethod, writeBody, writeOptions);
      assert.equal(writeResponse.status, 403, `${deniedRole} write`);
      assert.deepEqual(harness.counters(), { businessRequests: 0, clientBusinessRequests: 0, mutations: 0 });
    }

    harness.setRole(null);
    harness.resetCounters();
    const [noRoleReadMethod, noRoleReadBody, noRoleReadOptions] = spec.read();
    const noRoleRead = await harness.invoke(noRoleReadMethod, noRoleReadBody, noRoleReadOptions);
    assert.equal(noRoleRead.status, 200, 'legacy no-role user read remains allowed');
    assert.ok(harness.counters().businessRequests + harness.counters().clientBusinessRequests > 0);
    harness.resetCounters();
    const [noRoleWriteMethod, noRoleWriteBody, noRoleWriteOptions] = spec.write();
    const noRoleWrite = await harness.invoke(noRoleWriteMethod, noRoleWriteBody, noRoleWriteOptions);
    assert.equal(noRoleWrite.status, 200, 'legacy no-role user write remains allowed');
    assert.equal(harness.counters().mutations, 1);

    harness.resetCounters();
    const anonymous = await harness.invoke(...spec.read().slice(0, 2), { authorization: false });
    assert.equal(anonymous.status, 401);
    assert.deepEqual(harness.counters(), { businessRequests: 0, clientBusinessRequests: 0, mutations: 0 });

    for (const deniedRole of ['unknown', ['user', 'guest']]) {
      harness.setRole(deniedRole);
      harness.resetCounters();
      const [method, body, options] = spec.read();
      assert.equal((await harness.invoke(method, body, options)).status, 403, `${deniedRole} read`);
      assert.deepEqual(harness.counters(), { businessRequests: 0, clientBusinessRequests: 0, mutations: 0 });
    }

    harness.setRole('user');
    harness.resetCounters();
    const [readMethod, readBody, readOptions] = spec.read();
    const readResponse = await harness.invoke(readMethod, readBody, readOptions);
    assert.equal(readResponse.status, 200, 'registered user read');
    assert.ok(harness.counters().businessRequests + harness.counters().clientBusinessRequests > 0);
    if (spec.name === 'vehicle-crud') {
      const result = await readResponse.json();
      assert.equal(result.data[0].veh_call_sign, 'Engine 1');
    }

    for (const authorizedRole of ['user', 'administrator', 'system_admin']) {
      harness.setRole(authorizedRole);
      harness.resetCounters();
      const [writeMethod, writeBody, writeOptions] = spec.write();
      const writeResponse = await harness.invoke(writeMethod, writeBody, writeOptions);
      assert.equal(writeResponse.status, 200, `${authorizedRole} write`);
      assert.equal(harness.counters().mutations, 1, 'write reaches the synthetic data adapter');
      assert.equal(harness.getKeyUsed(), true, 'replacement secret key is used');
      assert.equal(harness.getKeyBearerUsed(), false, 'replacement secret key is not sent as a legacy bearer token');
      if (spec.name === 'vehicle-assignments-crud') assert.equal(harness.getClientKey(), secretKey);
      assert.ok(harness.writtenRows.length > 0);
      if (spec.name === 'vehicle-crud') {
        assert.equal(harness.writtenRows[0].call_sign_id, 1);
        assert.equal(harness.writtenRows[0].created_by, userId);
      }
    }
  });
}
