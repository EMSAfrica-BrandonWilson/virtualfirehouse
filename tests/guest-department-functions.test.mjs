import { strict as assert } from 'node:assert';
import { test } from 'node:test';

test('department endpoints enforce role checks and preserve authorized operations', async () => {
  const originalFetch = globalThis.fetch;
  const originalDeno = Object.getOwnPropertyDescriptor(globalThis, 'Deno');
  let handler;
  let roles = ['pending'];
  const businessRequests = [];
  const hostedColumns = new Set([
    'id', 'dept_name', 'dept_city', 'dept_suburb', 'dept_street_name', 'dept_street_number',
    'dept_telephone', 'dept_picture_url', 'created_at', 'updated_at', 'department_type',
    'number_of_fire_stations', 'number_of_fire_vehicles', 'number_of_staff', 'head_of_department',
    'contact_email', 'description', 'operational_status', 'dept_type', 'dept_country', 'is_default',
  ]);
  let department = Object.fromEntries([...hostedColumns].map((column) => [column, null]));
  Object.assign(department, {
    id: 12,
    dept_name: 'Example Fire Department',
    dept_city: 'Example City',
    dept_telephone: 'private telephone',
    dept_street_number: '42',
    head_of_department: 'private contact',
    contact_email: 'private@example.invalid',
    dept_picture_url: 'https://project.example.invalid/storage/v1/object/public/department-images/logo.png',
  });

  Object.defineProperty(globalThis, 'Deno', {
    configurable: true,
    value: {
      serve: (nextHandler) => { handler = nextHandler; },
      env: { get: (name) => name === 'SUPABASE_URL' ? 'https://project.example.invalid'
        : name === 'SUPABASE_SECRET_KEYS' ? JSON.stringify({ default: 'replacement-secret-key' }) : undefined },
    },
  });
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'eacb8b21-4f82-47a3-b7d8-6c77e9c70401' });
    if (url.includes('/user_roles?')) return Response.json(roles.map((role_name) => ({ role_name })));
    businessRequests.push({ url, ...init });
    assert.equal(new Headers(init.headers).get('apikey'), 'replacement-secret-key');
    assert.equal(new Headers(init.headers).get('authorization'), null);
    const parsedUrl = new URL(url);
    if (parsedUrl.pathname.endsWith('/rest/v1/02_admin_register_fd1_departments')) {
      const selected = parsedUrl.searchParams.get('select');
      const selectedColumns = selected ? selected.split(',') : [];
      const filteredColumns = ['id', 'dept_name'];
      const orderedColumns = parsedUrl.searchParams.get('order')?.split('.')[0] ?? null;
      const invalidColumn = [...selectedColumns, ...filteredColumns, ...(orderedColumns ? [orderedColumns] : [])]
        .find((column) => !hostedColumns.has(column));
      if (invalidColumn) return Response.json({ message: `column ${invalidColumn} does not exist` }, { status: 400 });
      if (init.method === 'GET') {
        const row = selected ? Object.fromEntries(selectedColumns.map((column) => [column, department[column]])) : department;
        return Response.json([row]);
      }
      if (init.method === 'POST' || init.method === 'PATCH') {
        const payload = JSON.parse(init.body);
        const invalidPayloadColumn = Object.keys(payload).find((column) => !hostedColumns.has(column));
        if (invalidPayloadColumn) return Response.json({ message: `column ${invalidPayloadColumn} does not exist` }, { status: 400 });
        department = { ...department, ...payload };
        return Response.json([department], { status: init.method === 'POST' ? 201 : 200 });
      }
      if (init.method === 'DELETE') return new Response(null, { status: 204 });
    }
    if (init.method === 'DELETE') return new Response(null, { status: 204 });
    return Response.json([]);
  };

  const functions = [
    { name: 'department-crud', path: '../supabase/functions/department-crud/index.ts' },
    { name: 'departments-crud', path: '../supabase/functions/departments-crud/index.ts' },
    { name: 'delete-department', path: '../supabase/functions/delete-department/index.ts' },
  ];
  const headers = { authorization: 'Bearer user-token', 'content-type': 'application/json' };
  const departmentCrudPayload = {
    deptName: 'Example Fire Department', deptCity: 'Example City', deptSuburb: 'Suburb',
    deptStreetName: 'Main Street', deptStreetNumber: '42', deptTelephone: '555-0100',
    departmentType: 'Municipal', departmentCountry: 'Example Country',
    numberOfFireStations: 2, numberOfFireVehicles: 3, numberOfStaff: 4,
    headOfDepartment: 'Example contact', contactEmail: 'contact@example.invalid',
    description: 'Description', operationalStatus: 'Active',
  };
  const departmentsCrudPayload = {
    departmentId: 12, deptName: 'Example Fire Department', deptCity: 'Example City',
    deptSuburb: 'Suburb', deptStreetName: 'Main Street', deptStreetNumber: '42',
    deptTelephone: '555-0100', deptType: 'Municipal', deptCountry: 'Example Country',
    numberOfFireStations: 2, numberOfFireVehicles: 3, numberOfStaff: 4,
    headOfDepartment: 'Example contact', contactEmail: 'contact@example.invalid',
    description: 'Description', operationalStatus: 'Active',
  };
  const call = (method, path = '', body) => handler(new Request(`https://function.example.invalid/${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }));

  try {
    for (const fn of functions) {
      handler = undefined;
      await import(fn.path);
      assert.equal(typeof handler, 'function', `${fn.name} did not register a handler`);
      roles = ['pending'];
      businessRequests.length = 0;
      const pendingRequest = fn.name === 'delete-department'
        ? await call('POST', '', { departmentId: 12 })
        : await call('GET');
      assert.equal(pendingRequest.status, 403, `${fn.name} should deny pending users`);
      assert.equal(businessRequests.length, 0, `${fn.name} reached department data for a pending user`);

      roles = ['guest'];
      businessRequests.length = 0;
      if (fn.name === 'department-crud' || fn.name === 'departments-crud') {
        const guestResponse = await call('GET');
        assert.equal(guestResponse.status, 200, `${fn.name} should allow an approved guest read`);
        const guestPayload = await guestResponse.json();
        const row = fn.name === 'departments-crud' ? guestPayload.data.departments[0] : guestPayload.data[0];
        assert.deepEqual(Object.keys(row).sort(), ['dept_city', 'dept_name', 'id']);
        assert.ok(businessRequests[0].url.includes('select=id,dept_name,dept_city'));
      }
      businessRequests.length = 0;
      const guestWrite = fn.name === 'department-crud'
        ? await call('POST', 'function?method=DELETE&id=12')
        : fn.name === 'departments-crud'
          ? await call('PUT', '', { departmentId: 12 })
          : await call('POST', '', { departmentId: 12 });
      assert.equal(guestWrite.status, 403, `${fn.name} should deny guest writes`);
      assert.equal(businessRequests.length, 0, `${fn.name} reached department data for a guest write`);

      roles = ['user'];
      businessRequests.length = 0;
      if (fn.name !== 'delete-department') {
        const fullRead = await call('GET');
        assert.equal(fullRead.status, 200, `${fn.name} should preserve authenticated legacy reads`);
        const readPayload = await fullRead.json();
        const fullReadRow = fn.name === 'departments-crud' ? readPayload.data.departments[0] : readPayload.data[0];
        assert.deepEqual(Object.keys(fullReadRow).sort(), [...hostedColumns].sort());
      }

      businessRequests.length = 0;
      const userDelete = fn.name === 'department-crud'
        ? await call('GET', 'function?method=DELETE&id=12')
        : fn.name === 'departments-crud'
          ? await call('DELETE', '', { departmentId: 12 })
          : await call('POST', '', { departmentId: 12 });
      assert.equal(userDelete.status, 403, `${fn.name} should restrict deletion to administrators`);
      assert.equal(businessRequests.length, 0, `${fn.name} reached department data for a non-admin delete`);

      businessRequests.length = 0;
      if (fn.name === 'department-crud') {
        const createResponse = await call('POST', '', departmentCrudPayload);
        assert.equal(createResponse.status, 200);
        const created = (await createResponse.json()).data.department;
        assert.equal(created.dept_country, 'Example Country');
        assert.equal(created.department_type, 'Municipal');
        assert.equal(created.department_country, undefined);
        assert.equal((await call('PUT', 'function?id=12', departmentCrudPayload)).status, 200);
        const writes = businessRequests.filter((request) => request.method === 'POST' || request.method === 'PATCH');
        assert.equal(JSON.parse(writes[0].body).dept_country, 'Example Country');
        assert.equal(JSON.parse(writes[0].body).department_type, 'Municipal');
        assert.equal(JSON.parse(writes[1].body).dept_country, 'Example Country');
        assert.equal(JSON.parse(writes[1].body).department_type, 'Municipal');
      } else if (fn.name === 'departments-crud') {
        assert.equal((await call('POST', '', { deptName: department.dept_name })).status, 200);
        assert.equal((await call('PUT', '', {
          ...departmentsCrudPayload, pictureData: 'data:image/png;base64,YQ==', fileName: 'test.png',
        })).status, 200);
        const updateRequest = businessRequests.find((request) => request.method === 'PATCH');
        assert.equal(JSON.parse(updateRequest.body).dept_country, 'Example Country');
        assert.equal(JSON.parse(updateRequest.body).dept_type, 'Municipal');
        assert.ok(businessRequests.some((request) => request.url.includes('/storage/v1/object/department-images/')
          && request.method === 'POST'), 'Logo upload was not attempted');
        assert.match(JSON.parse(updateRequest.body).dept_picture_url, /\/department-images\/dept_\d+_test\.png$/);
      }
      if (fn.name !== 'delete-department') {
        assert.ok(businessRequests.some((request) => request.url.includes('/rest/v1/02_admin_register_fd1_departments')
          && (request.method === 'POST' || request.method === 'PATCH')
          || request.url.includes('/rest/v1/02_admin_register_fd1_departments?dept_name=')),
        `${fn.name} should preserve legacy user writes and duplicate checks`);
      }

      roles = [];
      businessRequests.length = 0;
      if (fn.name === 'department-crud') {
        assert.equal((await call('POST', '', { deptName: department.dept_name, deptCity: department.dept_city, deptTelephone: '555-0100' })).status, 200);
        assert.equal((await call('PUT', 'function?id=12', { deptName: department.dept_name })).status, 200);
        assert.equal((await call('GET', 'function?method=DELETE&id=12')).status, 403);
      } else if (fn.name === 'departments-crud') {
        assert.equal((await call('POST', '', { deptName: department.dept_name })).status, 200);
        assert.equal((await call('PUT', '', { departmentId: 12, deptName: department.dept_name })).status, 200);
        assert.equal((await call('DELETE', '', { departmentId: 12 })).status, 403);
      } else {
        assert.equal((await call('POST', '', { departmentId: 12 })).status, 403);
      }
      if (fn.name !== 'delete-department') {
        assert.ok(businessRequests.some((request) => request.method === 'POST' || request.method === 'PATCH'
          || request.url.includes('/rest/v1/02_admin_register_fd1_departments?dept_name=')),
        `${fn.name} should map a role-less account to the legacy user role`);
      }

      roles = ['administrator'];
      businessRequests.length = 0;
      if (fn.name === 'department-crud') {
        assert.equal((await call('POST', '', { deptName: department.dept_name, deptCity: department.dept_city, deptTelephone: '555-0100' })).status, 200);
        assert.equal((await call('PUT', 'function?id=12', { deptName: department.dept_name, deptCity: department.dept_city })).status, 200);
        assert.equal((await call('GET', 'function?method=DELETE&id=12')).status, 200);
        assert.ok(businessRequests.some((request) => request.url.includes('/rest/v1/02_admin_register_fd1_departments') && request.method === 'POST'));
        assert.ok(businessRequests.some((request) => request.url.includes('/rest/v1/02_admin_register_fd1_departments') && request.method === 'PATCH'));
        assert.ok(businessRequests.some((request) => request.url.includes('/rest/v1/02_admin_register_fd1_departments') && request.method === 'DELETE'));
      } else if (fn.name === 'departments-crud') {
        assert.equal((await call('POST', '', { deptName: department.dept_name })).status, 200);
        assert.equal((await call('PUT', '', { departmentId: 12, deptName: department.dept_name })).status, 200);
        assert.equal((await call('DELETE', '', { departmentId: 12 })).status, 200);
        assert.ok(businessRequests.some((request) => request.url.includes('/rest/v1/02_admin_register_fd1_departments?dept_name=')));
        assert.ok(businessRequests.some((request) => request.url.includes('/rest/v1/02_admin_register_fd1_departments') && request.method === 'PATCH'));
        assert.ok(businessRequests.some((request) => request.url.includes('/rest/v1/02_admin_register_fd1_departments') && request.method === 'DELETE'));
      } else {
        assert.equal((await call('POST', '', { departmentId: 12 })).status, 200);
        assert.ok(businessRequests.some((request) => request.url.includes('/rest/v1/02_admin_register_fd1_departments') && request.method === 'DELETE'));
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (originalDeno) Object.defineProperty(globalThis, 'Deno', originalDeno);
    else Reflect.deleteProperty(globalThis, 'Deno');
  }
});
