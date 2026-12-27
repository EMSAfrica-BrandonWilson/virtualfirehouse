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

    const access = await checkRequestAccess(req, supabaseUrl, serviceRoleKey, 'write');
    if ('message' in access) return jsonResponse({ error: access.message }, access.status);
    if (access.role !== 'administrator' && access.role !== 'system_admin') {
      return jsonResponse({ error: 'Administrator access is required.' }, 403);
    }

    const requestData = await req.json();
    const { departmentId } = requestData;
    if (!departmentId) throw new Error('Department ID is required');

    const headers = {      apikey: serviceRoleKey,
      'Content-Type': 'application/json',
    };
    const departmentFilter = encodeURIComponent(String(departmentId));
    const departmentResponse = await fetch(
      `${supabaseUrl}/rest/v1/02_admin_register_fd1_departments?id=eq.${departmentFilter}`,
      { method: 'DELETE', headers },
    );
    if (!departmentResponse.ok) {
      throw new Error('Failed to delete department.');
    }

    return jsonResponse({
      data: { success: true, message: 'Department and associated contact deleted successfully' },
    });
  } catch (error) {
    console.error('Error in delete-department:', error);
    return jsonResponse({
      error: {
        code: 'DELETE_DEPARTMENT_ERROR',
        message: error instanceof Error ? error.message : 'Failed to delete department',
      },
    }, 500);
  }
});
