import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ApplianceBayDoors } from '../src/pages/Control/Checklists/ApplianceBayDoors';
import { TwoWayRadios } from '../src/pages/Control/Checklists/TwoWayRadios';
import { Telephones } from '../src/pages/Control/Checklists/Telephones';

function TestViewer() {
  const location = useLocation();
  return createElement('div', { id: 'test-pdf-viewer' }, location.pathname);
}
function renderApp(root, path = '/control/ecc-checklists/appliance-bay-doors') {
  root.render(createElement(MemoryRouter, { initialEntries: [path] },
    createElement(Routes, null,
      createElement(Route, { path: '/control/ecc-checklists/appliance-bay-doors', element: createElement(ApplianceBayDoors) }),
      createElement(Route, { path: '/control/ecc-checklists/two-way-radios', element: createElement(TwoWayRadios) }),
      createElement(Route, { path: '/control/ecc-checklists/telephones', element: createElement(Telephones) }),
      createElement(Route, { path: '/pdf-viewer/*', element: createElement(TestViewer) }))));
}

const RealDate = Date;
let now = new RealDate(2026, 11, 29, 10, 15, 30).getTime();
window.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, message) {
  for (let i = 0; i < 250; i++) {
    if (predicate()) return;
    await wait(20);
  }
  throw new Error(message);
}
function assert(value, message) { if (!value) throw new Error(message); }
function select(id, value) {
  const element = document.getElementById(id);
  element.value = value;
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

async function run() {
  const root = createRoot(document.getElementById('root'));
  renderApp(root);
  await until(() => document.querySelectorAll('#completed-by option').length === 3, 'Eligible staff did not load');
  await until(() => document.querySelectorAll('[aria-labelledby="saved-checklists-title"] tbody time').length === 3, 'Saved checklists did not load');
  const section = document.querySelector('[aria-labelledby="saved-checklists-title"]');
  assert(section.querySelector('h2').textContent === 'Saved Checklists', 'Saved checklists heading is missing');
  const headers = [...section.querySelectorAll('thead th')];
  assert(headers.map(header => header.textContent).join(',') === 'Date and Time,Fire Station,Completed By,Print', 'Saved checklist headings are incorrect');
  assert(headers.every(header => getComputedStyle(header).position === 'sticky'), 'Saved headings are not sticky');
  assert(headers[2].getBoundingClientRect().width > headers[0].getBoundingClientRect().width && headers[2].getBoundingClientRect().width > headers[1].getBoundingClientRect().width, 'Completed By column is not wider');
  assert(getComputedStyle(headers[3]).textAlign === 'right', 'Print heading is not right-aligned');
  const times = [...section.querySelectorAll('tbody time')];
  assert(times.map(time => time.dateTime).join(',') === '2026-12-29T06:15:00Z,2026-12-28T07:15:00Z,2026-12-27T07:15:00Z', 'Saved records are not newest first');
  const rows = [...section.querySelectorAll('tbody tr')];
  assert(rows[0].children[0].textContent.includes(new Date('2026-12-29T06:15:00Z').toLocaleString()), 'Saved server date and time is missing');
  assert(rows[0].children[1].textContent === 'Station C' && rows[0].children[2].textContent === 'Person C', 'Saved fields are missing or in the wrong order');
  assert(rows.length === 3 && rows.every(row => row.children.length === 4) && rows[1].children[1].textContent === 'Station B' && rows[2].children[1].textContent === 'Station A', 'Records are not displayed one per row');
  const printCell = rows[0].children[3];
  assert(getComputedStyle(printCell).textAlign === 'right' && Math.abs(printCell.getBoundingClientRect().right - printCell.querySelector('button').getBoundingClientRect().right - 10) < 1, 'Print button is not aligned to the right edge');
  window.open = () => { throw new Error('Print attempted to open a new window'); };
  window.failDetailLoad = true;
  rows[0].querySelector('button').click();
  await until(() => section.textContent.includes('Detail unavailable'), 'PDF detail loading error was not shown');
  assert(!document.getElementById('test-pdf-viewer'), 'Failed PDF navigated away');
  window.failDetailLoad = false;
  select('station', '10');
  await wait(0);
  let confirmed = false;
  window.confirm = () => { confirmed = true; return false; };
  rows[0].querySelector('button').click();
  assert(confirmed && document.getElementById('station').value === '10' && !document.getElementById('test-pdf-viewer'), 'Cancelling navigation did not preserve the draft');
  select('station', '');
  await wait(0);
  const options = [...document.querySelectorAll('#completed-by option')].slice(1);
  assert(options[0].textContent === 'ARO - Alex Test', 'ARO rank or name is missing');
  assert(options[1].textContent === 'S-ARO - Sam Test', 'S-ARO rank or name is missing');
  assert(!options.some(option => option.value === '3' || option.value === '4'), 'Ineligible staff appeared');
  const completion = document.getElementById('completion-time');
  assert(completion.readOnly && completion.value === new Date().toLocaleString(), 'Current local completion time was not shown');
  now += 60_000;
  await until(() => completion.value === new Date().toLocaleString(), 'Current time did not advance');
  assert(document.getElementById('completion-time-help').textContent.includes('server'), 'Server timestamp explanation is missing');

  select('station', '10');
  select('completed-by', '1');
  await wait(0);
  document.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await until(() => window.savedChecklist, 'Checklist was not saved');
  await until(() => document.body.textContent.includes('Checklist saved'), 'Save confirmation missing');
  assert(window.savedChecklist.completed_by_staff_id === 1 && window.savedChecklist.completed_by_name === 'Alex Test', 'Saved staff snapshot changed');
  assert(!('completed_at' in window.savedChecklist), 'Client supplied the authoritative completion timestamp');
  assert(document.body.textContent.includes(new Date('2026-12-29T07:15:00Z').toLocaleString()), 'Server completion timestamp was not displayed');
  await until(() => section.querySelectorAll('tbody time').length === 4, 'Saved list did not refresh after saving');
  assert(section.querySelector('tbody tr').textContent.includes('Station One') && section.querySelector('tbody tr').textContent.includes('Alex Test'), 'New saved checklist is missing or out of order');

  select('station', '10');
  select('completed-by', '2');
  await wait(0);
  window.excludeSupervisor = true;
  window.savedChecklist = null;
  document.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await until(() => document.body.textContent.includes('no longer eligible'), 'Changed rank was not revalidated on save');
  assert(!window.savedChecklist, 'A no-longer-eligible staff member was saved');
  assert(document.querySelector('#completed-by option[value="2"]').disabled, 'Unavailable selected staff was not retained');
  window.confirm = () => true;
  [...section.querySelectorAll('tbody tr')][1].querySelector('button').click();
  await until(() => document.getElementById('test-pdf-viewer'), 'Same-tab PDF viewer did not open');
  const pdf = sessionStorage.getItem('pdf_appliance_bay_door_three');
  assert(document.getElementById('test-pdf-viewer').textContent === '/pdf-viewer/pdf_appliance_bay_door_three' && pdf?.startsWith('data:application/pdf'), 'PDF viewer was given the wrong record');
  const contents = atob(pdf.split(',')[1]);
  for (const text of ['Station C', 'Person C', 'Monthly Maintenance', 'Door works', 'Safety sensors', 'Not passed', 'Sensor damaged', 'Print User', 'Total Checks: 2', 'Report Uncontrolled', '/Subtype /Image']) assert(contents.includes(text), 'PDF is missing ' + text);

  assert(sessionStorage.getItem('pdf_source_path') === '/control/ecc-checklists/appliance-bay-doors', 'PDF return path is wrong');
  root.unmount();

  window.failSavedLoad = true;
  window.checklistRole = 'guest';
  const guestRoot = createRoot(document.getElementById('root'));
  renderApp(guestRoot);
  await until(() => document.body.textContent.includes('Unable to load saved checklists: Test database error'), 'Saved-list failure was not displayed');
  assert(document.body.textContent.includes('Read-only access'), 'Read-only access changed');
  window.failSavedLoad = false;
  document.querySelector('[aria-labelledby="saved-checklists-title"] button').click();
  await until(() => document.querySelectorAll('[aria-labelledby="saved-checklists-title"] tbody time').length === 4, 'Saved-list retry did not work for read-only access');
  assert(document.querySelector('[aria-labelledby="saved-checklists-title"] tbody button').disabled, 'Read-only account can generate a PDF');
  guestRoot.unmount();

  window.manySaved = true;
  const largeRoot = createRoot(document.getElementById('root'));
  renderApp(largeRoot);
  await until(() => document.querySelectorAll('[aria-labelledby="saved-checklists-title"] tbody time').length === 1001, 'Saved records after the first page did not load');
  assert(window.savedRanges.includes(1000), 'The second page of saved checklists was not requested');
  largeRoot.unmount();
  window.manySaved = false;

  window.emptySaved = true;
  const emptyRoot = createRoot(document.getElementById('root'));
  renderApp(emptyRoot);
  await until(() => document.body.textContent.includes('No saved checklists yet.'), 'Saved-list empty state is missing');
  emptyRoot.unmount();

  window.emptySaved = false;
  window.excludeSupervisor = false;
  window.checklistRole = 'administrator';
  for (const [path, title, kind, frequency, count, existingId, expectedStation] of [
    ['/control/ecc-checklists/two-way-radios', 'Portable Radios Checklist', 'portable_radios', 'weekly', 16, 'radio', 'Radio Station'],
    ['/control/ecc-checklists/telephones', 'Telephones Checklist', 'telephones', 'monthly', 21, 'telephone', 'Telephone Station']
  ]) {
    const page = createRoot(document.getElementById('root'));
    renderApp(page, path);
    await until(() => document.querySelectorAll('#completed-by option').length === 3 && document.querySelector('[aria-labelledby="saved-checklists-title"] tbody tr'), 'Communications checklist failed to load');
    assert(document.querySelector('h1').textContent.trim() === title, 'Wrong communications title');
    const image = document.querySelector('main img');
    assert(image.getAttribute('src') === '/images/ControlRoom.png', 'Header image was not restored');
    const imageResponse = await fetch(image.src);
    assert(imageResponse.ok && imageResponse.headers.get('content-type').startsWith('image/'), 'Header image did not load');
    assert(document.querySelectorAll('[aria-labelledby="saved-checklists-title"] tbody tr').length === 1 && document.querySelector('[aria-labelledby="saved-checklists-title"] tbody').textContent.includes(expectedStation), 'Saved records leaked between checklist types');
    select('check-type', frequency);
    select('station', '10');
    select('completed-by', '1');
    await wait(0);
    assert(document.querySelectorAll('input[type="checkbox"]').length === count, 'Wrong number of checks for selected frequency');
    const checkbox = document.querySelector('input[type="checkbox"]');
    checkbox.click();
    await wait(0);
    const reason = document.querySelector('textarea');
    assert(reason && reason.required, 'Unchecked check requires a reason');
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(reason, 'Needs repair');
    reason.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(0);
    window.savedChecklist = null;
    document.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await until(() => window.savedChecklist, 'Communications checklist was not saved');
    assert(window.savedChecklist.checklist_kind === kind && window.savedChecklist.check_type === frequency && window.savedChecklist.results.length === count && window.savedChecklist.results[0].reason === 'Needs repair' && !('completed_at' in window.savedChecklist), 'Saved communications payload is incorrect');
    await until(() => document.querySelectorAll('[aria-labelledby="saved-checklists-title"] tbody tr').length === 2, 'Communications saved list did not refresh');
    [...document.querySelectorAll('[aria-labelledby="saved-checklists-title"] tbody tr')].find(row => row.textContent.includes(expectedStation)).querySelector('button').click();
    await until(() => document.getElementById('test-pdf-viewer'), 'Communications PDF did not open');
    assert(document.getElementById('test-pdf-viewer').textContent === '/pdf-viewer/pdf_' + kind + '_' + existingId, 'Wrong communications PDF route');
    const generated = atob(sessionStorage.getItem('pdf_' + kind + '_' + existingId).split(',')[1]);
    assert(generated.includes(title) && generated.includes(expectedStation), 'Communications PDF has wrong content');
    assert(sessionStorage.getItem('pdf_source_path') === path, 'Wrong communications PDF return path');
    page.unmount();
  }
}

run().then(() => { document.body.dataset.result = 'pass'; }).catch(error => {
  document.body.dataset.result = 'fail';
  document.body.dataset.error = error.stack || String(error);
});
