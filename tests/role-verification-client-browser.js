import { createRoleVerificationClient, getSupabaseClient } from '../src/lib/supabase/client';

async function run() {
  const shared = getSupabaseClient();
  shared.auth.getSession = () => new Promise(() => {});
  let requests = 0;
  let authorization;
  let mode = 'success';
  window.fetch = async (_url, init) => {
    requests++;
    authorization = new Headers(init.headers).get('Authorization');
    if (mode === 'unauthorized') return new Response(JSON.stringify({ message: 'invalid session' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    if (mode === 'pending') return new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    });
    return new Response(JSON.stringify([{ role_name: 'pending' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };
  mode = 'unauthorized';
  const denied = await createRoleVerificationClient('expired-test-token').from('user_roles').select('role_name');
  if (!denied.error || denied.status !== 401) throw new Error('Rejected session did not fail closed');
  mode = 'pending';
  const controller = new AbortController();
  const pending = createRoleVerificationClient('pending-test-token').from('user_roles').select('role_name').abortSignal(controller.signal).then(result => result);
  setTimeout(() => controller.abort(), 20);
  const aborted = await pending;
  if (!aborted.error || !controller.signal.aborted) throw new Error('Aborted role query did not fail');
  mode = 'success';
  requests = 0;
  const token = 'session-token-for-test';
  const result = await Promise.race([
    createRoleVerificationClient(token).from('user_roles').select('role_name').eq('user_id', 'test-user'),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Role query stalled behind session lookup')), 1000))
  ]);
  if (result.error || result.data?.[0]?.role_name !== 'pending') throw new Error('Role query did not return server result');
  if (requests !== 1 || authorization !== `Bearer ${token}`) throw new Error('Role query did not use the requested session token');
}
run().then(() => { document.body.dataset.result = 'pass'; }).catch(error => {
  document.body.dataset.result = 'fail';
  document.body.dataset.error = error.stack || String(error);
});
