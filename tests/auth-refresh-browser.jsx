import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../src/contexts/AuthContext';
import { ProtectedRoute } from '../src/components/ProtectedRoute';
import { RouteGuard } from '../src/components/RouteGuard';
import { SystemAdminRoute } from '../src/components/SystemAdminRoute';
import { useAccountRole } from '../src/hooks/useAccountRole';
import { mockAuth } from './auth-refresh-supabase-mock';
import '../src/index.css';

function Form({ id }) {
  const [value, setValue] = useState('');
  return React.createElement('input', { id, value, onChange: event => setValue(event.target.value) });
}

function RoleStatus() {
  const { role, error } = useAccountRole();
  return React.createElement('output', { id: 'role-status' }, error ? 'error' : role || 'loading');
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, message) {
  for (let count = 0; count < 150; count++) {
    if (predicate()) return;
    await wait(20);
  }
  throw new Error(message);
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function type(input, value) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function run() {
  const originalSetInterval = window.setInterval;
  window.setInterval = (callback, delay, ...args) => originalSetInterval(callback, delay === 30_000 ? 100 : delay, ...args);
  sessionStorage.setItem('pdf_unverified_document', 'data:application/pdf;base64,AA==');
  createRoot(document.getElementById('root')).render(
    React.createElement(AuthProvider, null,
      React.createElement(RoleStatus),
      React.createElement(ProtectedRoute, null, React.createElement(Form, { id: 'protected' })),
      React.createElement(MemoryRouter, { initialEntries: ['/home'] },
        React.createElement(RouteGuard, null, React.createElement('div', { style: { height: '100vh' } }, React.createElement(Form, { id: 'guarded' })))),
      React.createElement(MemoryRouter, { initialEntries: ['/'] },
        React.createElement(RouteGuard, null, React.createElement(Form, { id: 'home' }))),
      React.createElement(SystemAdminRoute, null, React.createElement(Form, { id: 'admin' }))
    )
  );
  await until(() => document.getElementById('protected') && document.getElementById('guarded') && document.getElementById('home') && document.getElementById('admin'), 'Initial forms did not load');
  assert(sessionStorage.getItem('pdf_unverified_document') === null, 'Initial role verification retained an unowned cached PDF');
  const protectedInput = document.getElementById('protected');
  const guardedInput = document.getElementById('guarded');
  const homeInput = document.getElementById('home');
  const adminInput = document.getElementById('admin');
  type(protectedInput, 'unfinished protected form');
  type(guardedInput, 'unfinished route-guard form');
  type(homeInput, 'home content');
  type(adminInput, 'unfinished administrator form');
  await wait(50);
  guardedInput.focus();
  const queriesBeforeWait = mockAuth.roleQueryCount();
  await wait(350);
  assert(mockAuth.roleQueryCount() === queriesBeforeWait, 'A periodic role verification still runs');
  assert(document.activeElement === guardedInput && guardedInput.value === 'unfinished route-guard form', 'Periodic verification interrupted form entry');
  assert(!guardedInput.closest('[inert]') && !guardedInput.closest('[hidden]'), 'Periodic verification disabled the form');
  window.setInterval = originalSetInterval;
  const dialog = document.createElement('dialog');
  const dialogButton = document.createElement('button');
  dialogButton.textContent = 'Dialog action';
  dialog.appendChild(dialogButton);
  guardedInput.parentElement.appendChild(dialog);
  dialog.showModal();
  const initialScrollHeight = document.documentElement.scrollHeight;
  const initialWidth = document.documentElement.clientWidth;
  const initialPageWidth = guardedInput.parentElement.getBoundingClientRect().width;

  mockAuth.hold();
  mockAuth.emit('TOKEN_REFRESHED', 'first', 'token-2');
  await wait(400);
  assert(document.documentElement.scrollHeight === initialScrollHeight, 'Recheck changed page height and can cause scrollbar flicker');
  assert(document.documentElement.clientWidth === initialWidth && guardedInput.parentElement.getBoundingClientRect().width === initialPageWidth, 'Recheck changed page width');
  assert(document.getElementById('protected') === protectedInput, 'Background profile refresh unmounted the protected form');
  assert(protectedInput.value === 'unfinished protected form', 'Protected form data was lost');
  assert(document.getElementById('guarded') === guardedInput, 'Token refresh unmounted the RouteGuard form');
  assert(guardedInput.value === 'unfinished route-guard form', 'RouteGuard form data was lost during token refresh');
  assert(!guardedInput.closest('[hidden]') && guardedInput.getClientRects().length > 0 && guardedInput.closest('[inert]'), 'Guarded page must remain visible and inert during verification');
  assert(dialog.hasAttribute('inert'), 'Open modal dialog was not made inert during verification');
  dialogButton.blur();
  dialogButton.focus();
  assert(document.activeElement !== dialogButton, 'Modal dialog accepted focus while verification was pending');
  const dialogRect = dialogButton.getBoundingClientRect();
  assert(document.elementFromPoint(dialogRect.left + dialogRect.width / 2, dialogRect.top + dialogRect.height / 2) !== dialogButton, 'Modal dialog accepted pointer targeting during verification');
  assert(document.getElementById('home') === homeInput && !homeInput.closest('[hidden]'), 'Home page disappeared during token verification');
  assert(homeInput.getClientRects().length > 0 && homeInput.closest('[inert]'), 'Home page must remain visible and inert during verification');
  homeInput.focus();
  assert(document.activeElement !== homeInput, 'Home page accepted focus while verification was pending');
  assert(document.getElementById('admin') === adminInput, 'Token refresh unmounted the administrator form');
  assert(!adminInput.closest('[hidden]') && adminInput.getClientRects().length > 0 && adminInput.closest('[inert]'), 'Administrator page must remain visible and inert during verification');
  adminInput.focus();
  assert(document.activeElement !== adminInput, 'Administrator page accepted focus while verification was pending');
  mockAuth.releaseProfiles();
  mockAuth.releaseRoles(true);
  await until(() => !adminInput.closest('[inert]') && !homeInput.closest('[inert]') && !dialog.hasAttribute('inert'), 'Access was not restored');
  dialogButton.focus();
  assert(document.activeElement === dialogButton, 'Modal dialog did not restore interaction');
  dialog.close();
  dialog.remove();
  homeInput.focus();
  assert(document.activeElement === homeInput && homeInput.value === 'home content', 'Home page did not restore interaction and state');
  assert(adminInput.value === 'unfinished administrator form', 'Administrator form data was lost');

  mockAuth.hold();
  window.dispatchEvent(new Event('focus'));
  await until(() => mockAuth.pendingRoleCount() === 1, 'RouteGuard role recheck did not start');
  assert(document.getElementById('guarded') === guardedInput, 'Role recheck unmounted the RouteGuard form');
  assert(guardedInput.value === 'unfinished route-guard form', 'RouteGuard form state changed during role recheck');
  assert(!guardedInput.closest('[hidden]') && guardedInput.closest('[inert]'), 'Guarded page disappeared or remained interactive during role recheck');
  assert(!homeInput.closest('[hidden]') && homeInput.closest('[inert]'), 'Home page disappeared or remained interactive during a role recheck');
  mockAuth.releaseRoles(true);
  await until(() => !guardedInput.closest('[inert]') && !homeInput.closest('[inert]'), 'RouteGuard did not restore content after role recheck');
  assert(document.getElementById('guarded') === guardedInput, 'Role recheck remounted the RouteGuard form');

  mockAuth.holdRoleRequests();
  document.dispatchEvent(new Event('visibilitychange'));
  await until(() => mockAuth.pendingRoleCount() === 1, 'Visible tab did not recheck account access');
  assert(guardedInput.closest('[inert]'), 'Content remained interactive while visibility access was checked');
  mockAuth.releaseRoles(true);
  await until(() => !guardedInput.closest('[inert]'), 'Content did not recover after visibility access check');

  mockAuth.hold();
  mockAuth.emit('TOKEN_REFRESHED', 'first', 'token-3');
  await wait(50);
  mockAuth.releaseRoles(false);
  mockAuth.releaseProfiles();
  await until(() => !document.getElementById('admin'), 'Revoked permissions did not remove the form');
  assert(document.querySelector('[role="alert"]')?.textContent.includes('restricted'), 'Permission denial was not displayed');

  sessionStorage.setItem('pdf_system_admin_document', 'data:application/pdf;base64,AA==');
  mockAuth.setRole('pending');
  window.dispatchEvent(new Event('focus'));
  await until(() => document.getElementById('role-status').textContent === 'pending', 'Pending role was not refreshed during the session');
  assert(sessionStorage.getItem('pdf_system_admin_document') === null, 'Role demotion retained a privileged cached PDF');
  await until(() => !document.getElementById('admin'), 'System-admin access survived demotion to pending');
  mockAuth.setRole('user');
  window.dispatchEvent(new Event('focus'));
  await until(() => document.getElementById('role-status').textContent === 'user', 'Approval was not detected during the session');

  mockAuth.setRole('system_admin');
  window.dispatchEvent(new Event('focus'));
  await until(() => document.getElementById('admin'), 'System-admin access was not restored after role promotion');
  const refreshedAdminInput = document.getElementById('admin');
  type(refreshedAdminInput, 'form retained during role check');

  mockAuth.holdRoleRequests();
  mockAuth.setRole('pending');
  window.dispatchEvent(new Event('focus'));
  await until(() => mockAuth.pendingRoleCount() === 1, 'First overlapping role check did not start');
  mockAuth.setRole('system_admin');
  window.dispatchEvent(new Event('focus'));
  await until(() => mockAuth.pendingRoleCount() === 2, 'Second overlapping role check did not start');
  mockAuth.resolveRoleRequest(1, 'system_admin');
  await until(() => !refreshedAdminInput.closest('[inert]'), 'Latest role verification did not restore administrator access');
  mockAuth.resolveRoleRequest(0, 'pending');
  await wait(100);
  assert(document.getElementById('role-status').textContent === 'system_admin', 'Stale role response overwrote the latest verification');

  mockAuth.hold();
  window.dispatchEvent(new Event('focus'));
  await wait(100);
  assert(document.getElementById('admin') === refreshedAdminInput, 'Role revalidation unmounted the administrator form');
  assert(!refreshedAdminInput.closest('[hidden]') && refreshedAdminInput.closest('[inert]'), 'Administrator page disappeared or remained interactive during revalidation');
  mockAuth.failRoles();
  await until(() => !document.getElementById('admin'), 'Failed role verification did not fail closed');
  assert(!document.getElementById('home'), 'Home page remained mounted after failed verification');
  assert(document.getElementById('role-status').textContent === 'error', 'Role verification error was not exposed');

  mockAuth.setRole('system_admin');
  window.dispatchEvent(new Event('focus'));
  await until(() => document.getElementById('admin'), 'Administrator access was not restored after verification failure');

  const originalSetTimeout = window.setTimeout;
  window.setTimeout = (callback, delay, ...args) => originalSetTimeout(callback, delay === 12_000 ? 50 : delay, ...args);
  mockAuth.holdRoleRequests();
  window.dispatchEvent(new Event('focus'));
  await until(() => document.body.textContent.includes('Access verification timed out.'), 'Hung verification did not time out');
  assert(mockAuth.roleRequestAborted(), 'Timed-out role request was not aborted');
  assert(!document.getElementById('guarded'), 'Protected content remained visible after verification timed out');
  const retryButton = [...document.querySelectorAll('button')].find(item => item.textContent === 'Try again');
  assert(retryButton, 'Access verification retry button was missing');
  mockAuth.releaseRoles(true);
  await wait(100);
  assert(!document.getElementById('guarded'), 'Late role response restored access after timeout');
  retryButton.click();
  await until(() => document.getElementById('guarded'), 'Retry did not restore access');
  window.setTimeout = originalSetTimeout;

  mockAuth.hold();
  mockAuth.emit('TOKEN_REFRESHED', 'first', 'token-4');
  mockAuth.releaseRoles(true);
  mockAuth.releaseProfiles();
  await until(() => document.getElementById('admin'), 'Administrator access was not restored for account-switch test');
  mockAuth.hold();
  mockAuth.emit('SIGNED_IN', 'second', 'token-5');
  await until(() => !document.getElementById('admin'), 'Previous account form survived an account switch');
  mockAuth.emit('SIGNED_OUT', null, null);
  await until(() => !document.getElementById('protected'), 'Protected form survived sign-out');
  mockAuth.releaseProfiles();
  mockAuth.releaseRoles(false);
}

run().then(() => { document.body.dataset.result = 'pass'; }).catch(error => {
  document.body.dataset.result = 'fail';
  document.body.dataset.error = error.stack || String(error);
});
