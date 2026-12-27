import React from 'react';
import { createRoot } from 'react-dom/client';
import { UserDisplayNameManager } from '../src/components/Admin/UserDisplayNameManager';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, message) {
  for (let i = 0; i < 250; i++) {
    if (predicate()) return;
    await wait(20);
  }
  throw new Error(message);
}
function assert(value, message) { if (!value) throw new Error(message); }
const deleteButton = () => [...document.querySelectorAll('button')].find(item => item.textContent.trim() === 'Delete All Users');

async function run() {
  window.sessionChecks = 0;
  window.invocations = [];
  window.mockSession = { data: { session: null }, error: null };
  window.mockInvocation = { data: null, error: null };
  window.fetch = async () => Response.json({ data: [{ id: '1', user_id: '1', email: 'synthetic@example.invalid', created_at: '2026-01-01' }] });
  const root = createRoot(document.getElementById('root'));
  root.render(React.createElement(UserDisplayNameManager));
  await until(() => deleteButton() && document.body.textContent.includes('synthetic@example.invalid'), 'Initial users did not load');

  let answers = [false];
  let confirmations = 0;
  window.confirm = () => { confirmations++; return answers.shift(); };
  deleteButton().click();
  assert(confirmations === 1 && window.sessionChecks === 0, 'First cancellation was not respected');
  answers = [true, false]; confirmations = 0;
  deleteButton().click();
  assert(confirmations === 2 && window.sessionChecks === 0, 'Second cancellation was not respected');

  answers = [true, true]; confirmations = 0;
  deleteButton().click();
  await until(() => document.body.textContent.includes('No active session. Please sign in again.'), 'Missing-session error was hidden');
  assert(confirmations === 2 && window.invocations.length === 0, 'Missing session triggered deletion');
  assert(document.body.textContent.includes('synthetic@example.invalid'), 'Missing session cleared the user list');

  window.mockSession = { data: { session: null }, error: { message: 'Session lookup failed' } };
  answers = [true, true];
  deleteButton().click();
  await until(() => document.body.textContent.includes('Session lookup failed'), 'Session error was hidden');
  assert(window.invocations.length === 0, 'Session error triggered deletion');

  window.mockSession = { data: { session: { access_token: 'synthetic-user-token' } }, error: null };
  window.mockInvocation = { data: null, error: { message: 'Edge Function returned a non-2xx status code', context: Response.json({ error: { message: 'System administrator access is required.' } }, { status: 403 }) } };
  answers = [true, true];
  deleteButton().click();
  await until(() => document.body.textContent.includes('System administrator access is required.'), 'Endpoint error was hidden');
  assert(window.invocations.length === 1, 'Expected one mocked invocation');
  const { name, options } = window.invocations[0];
  assert(name === 'admin-delete-all-users' && options.method === 'DELETE', 'Wrong endpoint or method');
  assert(options.headers.Authorization === 'Bearer synthetic-user-token', 'Session bearer header was not sent');
  assert(options.body.confirm_deletion === 'DELETE_ALL_USERS_CONFIRMED', 'Confirmation payload changed');
  assert(document.body.textContent.includes('synthetic@example.invalid'), 'Rejected deletion cleared the user list');

  window.mockInvocation = { data: { data: { summary: { deleted_auth_users: 1, auth_deletion_errors: [] } } }, error: null };
  answers = [true, true];
  deleteButton().click();
  await until(() => document.body.textContent.includes('Successfully deleted all users: 1 auth users deleted.'), 'Successful result was not displayed');
  assert(!document.body.textContent.includes('synthetic@example.invalid'), 'Successful deletion did not clear the list');
  root.unmount();
}

run().then(() => { document.body.dataset.result = 'pass'; }).catch(error => {
  document.body.dataset.result = 'fail';
  document.body.dataset.error = error.stack || String(error);
});
