import { checkRequestAccess } from '../_shared/request-access.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, PUT, DELETE, PATCH',
  'Access-Control-Max-Age': '86400',
  'Access-Control-Allow-Credentials': 'false',
};

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

const getSecretKey = (): string => {
  const rawKeys = Deno.env.get('SUPABASE_SECRET_KEYS');
  const keys: unknown = rawKeys ? JSON.parse(rawKeys) : null;
  return keys && typeof keys === 'object' && 'default' in keys && typeof keys.default === 'string'
    ? keys.default : '';
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = getSecretKey();
    if (!serviceRoleKey || !supabaseUrl) return jsonResponse({ error: 'Unable to verify user permissions.' }, 503);

    const url = new URL(req.url);
    const id = url.searchParams.get('id');
    const method = url.searchParams.get('method') || req.method;
    const isDelete = method === 'DELETE';
    const isRead = !isDelete && (req.method === 'GET' || method === 'GET');
    const access = await checkRequestAccess(req, supabaseUrl, serviceRoleKey, isRead ? 'read' : 'write');
    if ('message' in access) return jsonResponse({ error: access.message }, access.status);
    if (isDelete && access.role !== 'administrator' && access.role !== 'system_admin') {
      return jsonResponse({ error: 'Administrator access is required.' }, 403);
    }

    if (isRead) {
      const query = id
        ? `?id=eq.${encodeURIComponent(id)}`
        : '?order=created_at.desc';
      const guestProjection = access.role === 'guest'
        ? `${query.includes('?') ? '&' : '?'}select=id,dept_name,dept_city`
        : '';
      const response = await fetch(`${supabaseUrl}/rest/v1/02_admin_register_fd1_departments${query}${guestProjection}`, {
        method: 'GET',
        headers: { apikey: serviceRoleKey, 'Content-Type': 'application/json' },
      });
      if (!response.ok) throw new Error(`Failed to fetch departments: ${await response.text()}`);
      return jsonResponse({ data: await response.json() });
    }

    const hasBody = req.method === 'PUT' || (req.method === 'POST' && method !== 'DELETE');
    const requestData = hasBody ? await req.json() : null;
    if (req.method === 'POST' && (!method || method === 'POST')) {
      const {
        deptName, deptCity, deptSuburb, deptStreetName, deptStreetNumber, deptTelephone,
        departmentType, departmentCountry, numberOfFireStations, numberOfFireVehicles,
        numberOfStaff, headOfDepartment, contactEmail, description, operationalStatus,
        pictureData, fileName,
      } = requestData;
      if (!deptName || !deptCity || !deptTelephone) {
        throw new Error('Department name, city, and telephone are required');
      }

      let pictureUrl: string | null = null;
      if (pictureData && fileName) {
        try {
          const base64Data = pictureData.split(',')[1];
          const mimeType = pictureData.split(';')[0].split(':')[1];
          const binaryData = Uint8Array.from(atob(base64Data), character => character.charCodeAt(0));
          const uniqueFileName = `dept_${Date.now()}_${fileName}`;
          const uploadResponse = await fetch(`${supabaseUrl}/storage/v1/object/department-images/${uniqueFileName}`, {
            method: 'POST',
            headers: {              apikey: serviceRoleKey,
              'Content-Type': mimeType,
              'x-upsert': 'true',
            },
            body: binaryData,
          });
          if (uploadResponse.ok) {
            pictureUrl = `${supabaseUrl}/storage/v1/object/public/department-images/${uniqueFileName}`;
          }
        } catch (uploadError) {
          console.log('Department image upload failed; continuing without an image.', uploadError);
        }
      }

      const insertResponse = await fetch(`${supabaseUrl}/rest/v1/02_admin_register_fd1_departments`, {
        method: 'POST',
        headers: {          apikey: serviceRoleKey,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          dept_name: deptName,
          dept_city: deptCity,
          dept_suburb: deptSuburb || '',
          dept_street_name: deptStreetName || '',
          dept_street_number: deptStreetNumber || '',
          dept_telephone: deptTelephone,
          department_type: departmentType || '',
          dept_country: departmentCountry || '',
          number_of_fire_stations: numberOfFireStations || 0,
          number_of_fire_vehicles: numberOfFireVehicles || 0,
          number_of_staff: numberOfStaff || 0,
          head_of_department: headOfDepartment || '',
          contact_email: contactEmail || '',
          description: description || '',
          operational_status: operationalStatus || 'Active',
          dept_picture_url: pictureUrl,
        }),
      });
      if (!insertResponse.ok) throw new Error(`Database insert failed: ${await insertResponse.text()}`);
      const departments = await insertResponse.json();
      return jsonResponse({ data: { success: true, message: 'Department created successfully', department: departments[0] } });
    }

    if (method === 'PUT' || (req.method === 'POST' && id && method !== 'DELETE')) {
      if (!id) throw new Error('Department ID is required for updates');
      const {
        deptName, deptCity, deptSuburb, deptStreetName, deptStreetNumber, deptTelephone,
        departmentType, departmentCountry, numberOfFireStations, numberOfFireVehicles,
        numberOfStaff, headOfDepartment, contactEmail, description, operationalStatus,
        pictureData, fileName,
      } = requestData;
      let pictureUrl: string | null = null;
      if (pictureData && fileName) {
        try {
          const base64Data = pictureData.split(',')[1];
          const mimeType = pictureData.split(';')[0].split(':')[1];
          const binaryData = Uint8Array.from(atob(base64Data), character => character.charCodeAt(0));
          const uniqueFileName = `dept_${Date.now()}_${fileName}`;
          const uploadResponse = await fetch(`${supabaseUrl}/storage/v1/object/department-images/${uniqueFileName}`, {
            method: 'POST',
            headers: {              apikey: serviceRoleKey,
              'Content-Type': mimeType,
              'x-upsert': 'true',
            },
            body: binaryData,
          });
          if (uploadResponse.ok) {
            pictureUrl = `${supabaseUrl}/storage/v1/object/public/department-images/${uniqueFileName}`;
          }
        } catch (uploadError) {
          console.log('Department image upload failed; continuing without an image update.', uploadError);
        }
      }

      const updateData: Record<string, unknown> = {
        dept_name: deptName,
        dept_city: deptCity,
        dept_suburb: deptSuburb || '',
        dept_street_name: deptStreetName || '',
        dept_street_number: deptStreetNumber || '',
        dept_telephone: deptTelephone,
        department_type: departmentType || '',
        dept_country: departmentCountry || '',
        number_of_fire_stations: numberOfFireStations || 0,
        number_of_fire_vehicles: numberOfFireVehicles || 0,
        number_of_staff: numberOfStaff || 0,
        head_of_department: headOfDepartment || '',
        contact_email: contactEmail || '',
        description: description || '',
        operational_status: operationalStatus || 'Active',
        updated_at: new Date().toISOString(),
      };
      if (pictureUrl) updateData.dept_picture_url = pictureUrl;
      const updateResponse = await fetch(`${supabaseUrl}/rest/v1/02_admin_register_fd1_departments?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {          apikey: serviceRoleKey,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify(updateData),
      });
      if (!updateResponse.ok) throw new Error(`Database update failed: ${await updateResponse.text()}`);
      const departments = await updateResponse.json();
      return jsonResponse({ data: { success: true, message: 'Department updated successfully', department: departments[0] } });
    }

    if (method === 'DELETE') {
      if (!id) throw new Error('Department ID is required for deletion');
      const headers = { apikey: serviceRoleKey, 'Content-Type': 'application/json' };
      const getDepartment = await fetch(`${supabaseUrl}/rest/v1/02_admin_register_fd1_departments?id=eq.${encodeURIComponent(id)}`, {
        method: 'GET', headers,
      });
      if (getDepartment.ok) {
        const departments = await getDepartment.json();
        const imageUrl = departments?.[0]?.dept_picture_url;
        const imageName = typeof imageUrl === 'string' ? imageUrl.split('/').pop() : null;
        if (imageName) {
          try {
            await fetch(`${supabaseUrl}/storage/v1/object/department-images/${encodeURIComponent(imageName)}`, {
              method: 'DELETE', headers,
            });
          } catch {
            console.log('Department image cleanup failed; continuing with department deletion.');
          }
        }
      }
      const deleteResponse = await fetch(`${supabaseUrl}/rest/v1/02_admin_register_fd1_departments?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE', headers,
      });
      if (!deleteResponse.ok) throw new Error(`Database delete failed: ${await deleteResponse.text()}`);
      return jsonResponse({ data: { success: true, message: 'Department deleted successfully' } });
    }

    throw new Error(`Method ${method} not supported`);
  } catch (error) {
    console.error('Department CRUD error:', error);
    return jsonResponse({
      error: { code: 'DEPARTMENT_CRUD_FAILED', message: error instanceof Error ? error.message : 'Department request failed.' },
    }, 500);
  }
});
