import { strict as assert } from 'node:assert';
import { test } from 'node:test';

type Handler = (request: Request) => Promise<Response>;

test('document deletion enforces account roles before privileged requests', async () => {
  const originalFetch = globalThis.fetch;
  const originalDeno = Object.getOwnPropertyDescriptor(globalThis, 'Deno');
  let handler: Handler | undefined;
  let roles: string[] = [];
  let configured = true;
  let identityStatus = 200;
  let roleStatus = 200;
  let operations: { url: string; method: string; headers: Headers }[] = [];
  Object.defineProperty(globalThis, 'Deno', { configurable: true, value: {
    serve: (value: Handler) => { handler = value; },
    env: { get: (name: string) => name === 'SUPABASE_URL' ? 'https://local.example.invalid'
      : name === 'SUPABASE_SECRET_KEYS' && configured ? JSON.stringify({ default: 'replacement-key' }) : undefined },
  } });
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/auth/v1/user')) {
      return identityStatus === 200
        ? Response.json({ id: 'eacb8b21-4f82-47a3-b7d8-6c77e9c70401' })
        : Response.json({}, { status: identityStatus });
    }
    if (url.includes('/user_roles?')) {
      return roleStatus === 200 ? Response.json(roles.map(role_name => ({ role_name }))) : Response.json({}, { status: roleStatus });
    }
    operations.push({ url, method: init?.method ?? 'GET', headers: new Headers(init?.headers) });
    if (url.includes('/rest/v1/documents') && (!init?.method || init.method === 'GET')) {
      return Response.json([{ file_url: 'https://local.example.invalid/storage/v1/object/public/documents/example.pdf' }]);
    }
    return new Response(null, { status: 204 });
  };
  try {
    await import('../supabase/functions/delete-document/index.ts');
    assert.ok(handler);
    const invoke = async (documentId: unknown = '123', authorization = true) => {
      operations = [];
      const headers = new Headers({ 'content-type': 'application/json' });
      if (authorization) headers.set('authorization', 'Bearer test-session');
      return handler!(new Request('https://local.example.invalid/function', {
        method: 'POST', headers, body: JSON.stringify({ documentId }),
      }));
    };

    assert.equal((await invoke('123', false)).status, 401);
    for (const denied of [['pending'], ['guest'], ['user', 'guest'], ['unknown']]) {
      roles = denied;
      assert.equal((await invoke()).status, 403);
      assert.equal(operations.length, 0);
    }
    roles = ['user'];
    identityStatus = 503;
    assert.equal((await invoke()).status, 503);
    identityStatus = 200;
    roleStatus = 503;
    assert.equal((await invoke()).status, 503);
    roleStatus = 200;
    configured = false;
    assert.equal((await invoke()).status, 503);
    assert.equal(operations.length, 0);
    configured = true;
    assert.equal((await invoke('')).status, 400);
    assert.equal(operations.length, 0);

    for (const allowed of [[], ['user'], ['administrator'], ['system_admin']]) {
      roles = allowed;
      const response = await invoke('123&select=*');
      assert.equal(response.status, 200);
      assert.equal((await response.json()).success, true);
      assert.deepEqual(operations.map(operation => operation.method), ['GET', 'DELETE', 'DELETE']);
      for (const operation of operations) {
        assert.equal(operation.headers.get('apikey'), 'replacement-key');
        assert.equal(operation.headers.has('authorization'), false);
      }
      const query = new URL(operations[2].url).searchParams;
      assert.equal(query.get('id'), 'eq.123&select=*');
      assert.equal(query.has('select'), false);
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (originalDeno) Object.defineProperty(globalThis, 'Deno', originalDeno);
    else Reflect.deleteProperty(globalThis, 'Deno');
  }
});
