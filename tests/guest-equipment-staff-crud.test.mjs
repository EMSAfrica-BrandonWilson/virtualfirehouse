import { strict as assert } from 'node:assert';
import { test } from 'node:test';

const serviceKey = 'mock-secret-key';
const userId = 'eacb8b21-4f82-47a3-b7d8-6c77e9c70401';
const baseUrl = 'https://local.example.invalid';
const equipmentRow = {
  id: 'equipment-1', name: 'Hose', category: 'Equipment', type: 'Equipment', model: 'M1',
  serial_number: 'SER-1', manufacturer: 'Acme', purchase_date: '2024-01-01',
  warranty_expiry: '2027-01-01', condition: 'Good', location: 'Station A',
  created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-02T00:00:00Z',
};
const staffRow = {
  id: 'staff-1', department_id: 'department-1', staff_id: 'S-1', first_name: 'Test',
  last_name: 'Member', rank_id: 'rank-1', staff_image_url: 'https://local.example.invalid/image.png',
};

function jsonResponse(value, status = 200) {
  return Response.json(value, { status });
}

test('equipment-crud and staff-crud enforce access and preserve authenticated CRUD behavior with secret keys', async () => {
  const originalFetch = globalThis.fetch;
  const previousDeno = Object.getOwnPropertyDescriptor(globalThis, 'Deno');
  let currentRole = 'pending';
  let handlers = {};
  let businessCalls = [];
  let insertedEquipment;
  let updatedEquipment;
  let updatedStaff;
  let staffUploadHeaders;
  let secretKeys = JSON.stringify({ default: serviceKey });

  Object.defineProperty(globalThis, 'Deno', {
    configurable: true,
    value: {
      serve: (handler) => { handlers.last = handler; },
      env: {
        get: (name) => {
          if (name === 'SUPABASE_URL') return baseUrl;
          if (name === 'SUPABASE_SECRET_KEYS') return secretKeys;
          if (name === 'SUPABASE_SERVICE_ROLE_KEY') throw new Error('Legacy key must not be read');
          return undefined;
        },
      },
    },
  });

  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const headers = new Headers(init.headers);
    if (url.pathname === '/auth/v1/user') {
      assert.equal(headers.get('apikey'), serviceKey);
      assert.equal(headers.get('authorization'), 'Bearer mock-user-token');
      return jsonResponse({ id: userId });
    }
    if (url.pathname === '/rest/v1/user_roles') {
      assert.equal(headers.get('apikey'), serviceKey);
      return jsonResponse([{ role_name: currentRole }]);
    }

    businessCalls.push({ url, method: init.method ?? 'GET', headers, body: init.body });
    assert.equal(headers.get('apikey'), serviceKey, `${url.pathname} must use the replacement secret key`);
    assert.equal(headers.has('authorization'), false, `${url.pathname} must not send the legacy bearer key`);

    if (url.pathname === '/rest/v1/equipment' && (init.method ?? 'GET') === 'GET') {
      if (url.searchParams.get('select') === 'id') return jsonResponse([]);
      return jsonResponse([equipmentRow]);
    }
    if (url.pathname.startsWith('/rest/v1/equipment_types')
      || url.pathname.startsWith('/rest/v1/model_makes')
      || url.pathname.startsWith('/rest/v1/manufacturers')
      || url.pathname.startsWith('/rest/v1/location_departments')) return jsonResponse([]);
    if (url.pathname === '/rest/v1/equipment' && init.method === 'POST') {
      insertedEquipment = JSON.parse(init.body);
      return jsonResponse([{ ...insertedEquipment, id: 'equipment-new', created_at: '2024-02-01T00:00:00Z', updated_at: '2024-02-01T00:00:00Z' }]);
    }
    if (url.pathname === '/rest/v1/equipment' && init.method === 'PATCH') {
      updatedEquipment = JSON.parse(init.body);
      return jsonResponse([{ ...updatedEquipment, id: 'equipment-1', created_at: equipmentRow.created_at, updated_at: '2024-02-01T00:00:00Z' }]);
    }
    if (url.pathname === '/rest/v1/equipment' && init.method === 'DELETE') return jsonResponse(null);

    if (url.pathname === '/rest/v1/staff_vfh' && (init.method ?? 'GET') === 'GET') {
      return jsonResponse(url.searchParams.has('department_id') ? [] : [staffRow]);
    }
    if (url.pathname.startsWith('/rest/v1/emergency_departments')) return jsonResponse([{ id: 'department-1', dept_name: 'Test Station' }]);
    if (url.pathname.startsWith('/rest/v1/ranks')) return jsonResponse([{ id: 'rank-1', name: 'Captain' }]);
    if (url.pathname.startsWith('/storage/v1/object/staff-images/') && init.method === 'POST') {
      staffUploadHeaders = headers;
      return jsonResponse({});
    }
    if (url.pathname === '/rest/v1/staff_vfh' && init.method === 'PATCH') {
      updatedStaff = JSON.parse(init.body);
      return jsonResponse([{ ...staffRow, ...updatedStaff }]);
    }
    if (url.pathname === '/rest/v1/staff_vfh' && init.method === 'DELETE') return jsonResponse(null);
    throw new Error(`Unexpected mocked request: ${init.method ?? 'GET'} ${url.pathname}`);
  };

  try {
    await import('../supabase/functions/equipment-crud/index.ts');
    const equipmentHandler = handlers.last;
    assert.equal(typeof equipmentHandler, 'function');
    await import('../supabase/functions/staff-crud/index.ts');
    const staffHandler = handlers.last;
    assert.equal(typeof staffHandler, 'function');

    const invoke = (handler, method, body, includeAuth = true) => handler(new Request(`${baseUrl}/functions/v1/mock`, {
      method,
      headers: {
        ...(includeAuth ? { authorization: 'Bearer mock-user-token' } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }));

    businessCalls = [];
    assert.equal((await invoke(equipmentHandler, 'GET', undefined, false)).status, 401);
    assert.equal(businessCalls.length, 0, 'anonymous equipment request must not access business data');
    assert.equal((await invoke(equipmentHandler, 'GET')).status, 403);
    assert.equal(businessCalls.length, 0, 'pending equipment request must not access business data');
    assert.equal((await invoke(staffHandler, 'GET')).status, 403);
    assert.equal(businessCalls.length, 0, 'pending staff request must not access business data');

    currentRole = 'guest';
    assert.equal((await invoke(equipmentHandler, 'POST', { action: 'create', equipmentData: { equipment_name: 'Denied' } })).status, 403);
    assert.equal((await invoke(staffHandler, 'GET')).status, 403);
    assert.equal((await invoke(staffHandler, 'PUT', { staffId: 'staff-1' })).status, 403);
    assert.equal((await invoke(staffHandler, 'DELETE', { staffId: 'staff-1' })).status, 403);
    assert.equal(businessCalls.length, 0, 'guest staff reads and writes must be rejected before personal data access');
    const guestRead = await invoke(equipmentHandler, 'GET');
    assert.equal(guestRead.status, 200);
    assert.equal((await guestRead.json()).data[0].equipment_name, 'Hose');

    currentRole = 'user';
    const equipmentRead = await invoke(equipmentHandler, 'GET');
    const equipmentData = (await equipmentRead.json()).data[0];
    assert.equal(equipmentData.equipment_name, 'Hose');
    assert.equal(equipmentData.equipment_type_name, 'Equipment');

    const create = await invoke(equipmentHandler, 'POST', {
      action: 'create', equipmentData: { equipment_name: 'New Hose', equipment_type: 'Equipment', serial_number: 'SER-2' },
    });
    assert.equal(create.status, 200);
    assert.equal((await create.json()).data.id, 'equipment-new');
    assert.equal(insertedEquipment.name, 'New Hose');
    assert.equal(insertedEquipment.category, 'Equipment');

    const update = await invoke(equipmentHandler, 'POST', {
      action: 'update', equipmentId: 'equipment-1', equipmentData: { equipment_name: 'Updated Hose', serial_number: 'SER-3' },
    });
    assert.equal(update.status, 200);
    assert.equal((await update.json()).data.equipment_name, 'Updated Hose');
    assert.equal(updatedEquipment.name, 'Updated Hose');

    const equipmentDelete = await invoke(equipmentHandler, 'POST', { action: 'delete', equipmentId: 'equipment-1' });
    assert.equal(equipmentDelete.status, 200);
    assert.deepEqual((await equipmentDelete.json()).data, { success: true });

    for (const authorizedRole of ['user', 'administrator', 'system_admin']) {
      currentRole = authorizedRole;
      const staffRead = await invoke(staffHandler, 'GET');
      assert.equal(staffRead.status, 200, `${authorizedRole} retains staff list access`);
      const staffData = (await staffRead.json()).data.staff[0];
      assert.equal(staffData.department_name, 'Test Station');
      assert.equal(staffData.rank, 'Captain');
    }
    currentRole = 'user';

    const staffUpdate = await invoke(staffHandler, 'PUT', {
      staffId: 'staff-1', departmentId: 'department-1', staffIdNumber: 'S-1', firstName: 'Test', lastName: 'Member',
      rankId: 'rank-1', employmentStatus: 'Active',
    });
    assert.equal(staffUpdate.status, 200);
    assert.equal((await staffUpdate.json()).data.success, true);
    assert.equal(updatedStaff.department_id, 'department-1');
    assert.equal(updatedStaff.staff_id, 'S-1');

    const imageUpdate = await invoke(staffHandler, 'PUT', {
      staffId: 'staff-1', departmentId: 'department-1', staffIdNumber: 'S-1', firstName: 'Test', lastName: 'Member',
      staffPictureData: 'data:image/png;base64,AA==', fileName: 'staff.png',
    });
    assert.equal(imageUpdate.status, 200);
    assert.equal(staffUploadHeaders.get('apikey'), serviceKey);
    assert.equal(staffUploadHeaders.has('authorization'), false);

    const staffDelete = await invoke(staffHandler, 'DELETE', { staffId: 'staff-1' });
    assert.equal(staffDelete.status, 200);
    assert.equal((await staffDelete.json()).data.success, true);
    assert.ok(businessCalls.some(call => call.method === 'DELETE' && call.url.pathname === '/rest/v1/staff_vfh'));
    assert.ok(businessCalls.every(call => call.headers.get('apikey') === serviceKey));
    assert.ok(businessCalls.every(call => !call.headers.has('authorization')));

    secretKeys = undefined;
    businessCalls = [];
    assert.equal((await invoke(equipmentHandler, 'GET')).status, 500, 'missing replacement key fails closed');
    assert.equal((await invoke(staffHandler, 'GET')).status, 500, 'missing replacement key fails closed');
    assert.equal(businessCalls.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousDeno) Object.defineProperty(globalThis, 'Deno', previousDeno);
    else Reflect.deleteProperty(globalThis, 'Deno');
  }
});
