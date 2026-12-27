import { checkRequestAccess } from '../_shared/request-access.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, PUT, DELETE, PATCH',
  'Access-Control-Max-Age': '86400',
  'Access-Control-Allow-Credentials': 'false'
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const access = await checkRequestAccess(req, Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', 'write');
  if ('message' in access) return new Response(JSON.stringify({ error: { message: access.message } }), {
    status: access.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const requestData = await req.json();
    const { stationId } = requestData;
    if (!stationId) {
      throw new Error('Station ID is required');
    }
    const { error: contactError } = await supabase.from('fire_station_contacts').delete().eq('station_id', stationId);
    if (contactError) {
      console.error('Contact deletion error:', contactError);
    }
    const { error: stationError } = await supabase.from('fire_station_registrations').delete().eq('id', stationId);
    if (stationError) {
      throw new Error(`Failed to delete station: ${stationError.message}`);
    }
    return new Response(JSON.stringify({
      data: { success: true, message: 'Station and associated contact deleted successfully' }
    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (error) {
    console.error('Error in delete-station:', error);
    const errorResponse = {
      error: { code: 'DELETE_STATION_ERROR', message: error.message || 'Failed to delete station' }
    };
    return new Response(JSON.stringify(errorResponse), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
