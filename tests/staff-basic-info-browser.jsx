import React from 'react';
import { createRoot } from 'react-dom/client';
import { MainMaster } from '../src/components/Layout/MainMaster';
import { StaffBasicInfo } from '../src/pages/Admin/Register/Staff/StaffBasicInfo';

const root = createRoot(document.getElementById('root'));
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
async function openRecord(nationality, viewMode, key) {
  window.testNationality = nationality;
  sessionStorage.setItem('current_staff_id', '123');
  sessionStorage.setItem('basic_info_view_mode', String(viewMode));
  root.render(React.createElement(MainMaster, { key }, React.createElement(StaffBasicInfo)));
  await until(() => document.getElementById('employeeNumber')?.value === '1234', 'Staff record did not load');
  await until(() => document.body.textContent.includes(viewMode ? 'View Basic Information' : 'Edit Basic Information'), 'Expected form mode did not load');
  return document.getElementById('nationality');
}
async function run() {
  let nationality = await openRecord(null, false, 'blank');
  assert(nationality.value === 'Saudi Arabian', 'Missing nationality did not default to Saudi Arabian');
  assert(document.body.textContent.includes('Shift Distribution Reports'), 'Shift Distribution Reports menu item missing');
  assert(document.body.textContent.includes('Report: All Shifts'), 'Report: All Shifts menu item missing');
  assert(!document.body.textContent.includes('Report: Shift Distribution Lists') && !document.body.textContent.includes('Reports: Shifts'), 'Old menu labels remain');
  [...document.querySelectorAll('*')].find(item => item.textContent === 'Shift Distribution Reports').click();
  assert(window.lastNavigation === '/admin/register/staff/report-blue-shift', 'Shift distribution destination changed');
  [...document.querySelectorAll('*')].find(item => item.textContent === 'Report: All Shifts').click();
  assert(window.lastNavigation === '/admin/register/staff/reports-shifts', 'All shifts destination changed');
  nationality.value = 'South African';
  nationality.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(30);
  assert(nationality.value === 'South African', 'Default nationality could not be changed');

  const select = document.getElementById('operationalShiftId');
  const optionNames = () => [...select.options].map(option => option.textContent).join(',');
  const dialog = () => [...document.querySelectorAll('[role="dialog"]')].find(item => item.textContent.includes('Manage Operational Shifts'));
  const rowButton = name => [...dialog().querySelectorAll('tbody tr')].find(row => row.cells[0].textContent === name).querySelectorAll('button');
  const click = (name, label) => [...rowButton(name)].find(button => button.textContent === label).click();
  const enterName = async value => {
    const input = dialog().querySelector('#name');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(30);
  };
  const press = label => [...dialog().querySelectorAll('button')].find(button => button.textContent === label).click();
  window.confirm = () => true;

  document.querySelector('[aria-label="Operational shift options"]').click();
  await until(() => dialog()?.querySelector('tbody tr'), 'Shift options did not open');
  await enterName('Yellow Shift');
  press('Add Operational Shift');
  await until(() => optionNames().includes('Yellow Shift'), 'Added shift missing from dropdown');
  click('Yellow Shift', 'Edit');
  await wait(30);
  await enterName('Gold Shift');
  press('Update Operational Shift');
  await until(() => optionNames().includes('Gold Shift') && !optionNames().includes('Yellow Shift'), 'Edited shift not refreshed');
  await until(() => dialog().textContent.includes('Gold Shift'), 'Edited shift not listed');
  click('Gold Shift', 'Delete');
  await until(() => !optionNames().includes('Gold Shift'), 'Deleted shift still in dropdown');
  click('Blue Shift', 'Delete');
  await until(() => dialog().textContent.includes('3 staff member(s) are assigned'), 'Assigned shift delete was not blocked');
  assert(optionNames().includes('Blue Shift'), 'Assigned shift was deleted');
  press('Close');
  await until(() => !dialog(), 'Shift options did not close');
  nationality = await openRecord('South African', false, 'saved');
  assert(nationality.value === 'South African', 'Saved nationality was overwritten');
  nationality = await openRecord(null, true, 'view');
  assert(nationality.value === '', 'View mode showed an unsaved default');
}
run().then(() => { document.body.dataset.result = 'pass'; }).catch(error => {
  document.body.dataset.result = 'fail';
  document.body.dataset.error = error.stack || String(error);
});
