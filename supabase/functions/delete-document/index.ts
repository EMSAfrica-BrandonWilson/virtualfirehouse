import { checkRequestAccess } from '../_shared/request-access.ts';
import { getSupabaseSecretKey } from '../_shared/service-key.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, PUT, DELETE, PATCH',
  'Access-Control-Max-Age': '86400',
  'Access-Control-Allow-Credentials': 'false',
  'Content-Type': 'application/json',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = getSupabaseSecretKey();
  const access = await checkRequestAccess(req, supabaseUrl, serviceKey, 'write');
  if ('message' in access) {
    return Response.json({ error: access.message }, { status: access.status, headers: corsHeaders });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'A valid JSON request body is required' }, { status: 400, headers: corsHeaders });
  }
  if (!body || typeof body !== 'object' || !('documentId' in body)
    || (typeof body.documentId !== 'string' && typeof body.documentId !== 'number')
    || !String(body.documentId).trim()) {
    return Response.json({ error: 'documentId is required' }, { status: 400, headers: corsHeaders });
  }

  try {
    const documentId = encodeURIComponent(String(body.documentId));
    const getResponse = await fetch(`${supabaseUrl}/rest/v1/documents?id=eq.${documentId}&select=file_url`, {
      headers: { apikey: serviceKey, 'Content-Type': 'application/json' },
    });
    if (!getResponse.ok) {
      console.error('Failed to fetch document:', getResponse.status);
      return Response.json({ error: 'Failed to fetch document' }, { status: 500, headers: corsHeaders });
    }
    const documents: unknown = await getResponse.json();
    if (!Array.isArray(documents)) throw new Error('Invalid document response');
    if (documents.length === 0) {
      return Response.json({ error: 'Document not found' }, { status: 404, headers: corsHeaders });
    }
    const document: unknown = documents[0];
    if (!document || typeof document !== 'object' || !('file_url' in document) || typeof document.file_url !== 'string') {
      throw new Error('Invalid document file URL');
    }
    const filename = document.file_url.split('/').pop();
    if (filename) {
      const deleteFileResponse = await fetch(`${supabaseUrl}/storage/v1/object/documents/${filename}`, {
        method: 'DELETE', headers: { apikey: serviceKey },
      });
      if (!deleteFileResponse.ok) console.warn('Failed to delete document file:', deleteFileResponse.status);
    }
    const deleteDbResponse = await fetch(`${supabaseUrl}/rest/v1/documents?id=eq.${documentId}`, {
      method: 'DELETE', headers: { apikey: serviceKey, 'Content-Type': 'application/json' },
    });
    if (!deleteDbResponse.ok) {
      console.error('Failed to delete document record:', deleteDbResponse.status);
      return Response.json({ error: 'Database delete failed' }, { status: 500, headers: corsHeaders });
    }
    return Response.json({ success: true, message: 'Document deleted successfully' }, { headers: corsHeaders });
  } catch (error) {
    console.error('Document deletion failed:', error);
    return Response.json({ error: { code: 'FUNCTION_ERROR', message: 'Unable to delete document' } }, {
      status: 500, headers: corsHeaders,
    });
  }
});
