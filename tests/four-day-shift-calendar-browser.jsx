import React from 'react';
import { createRoot } from 'react-dom/client';
import { ShiftSystems } from '../src/pages/Admin/Register/ShiftSystems';

const RealDate = Date;
window.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [2027, 0, 1, 12])); }
  static now() { return new RealDate(2027, 0, 1, 12).getTime(); }
};
localStorage.setItem('defaultShiftSystem:guest', '(4x12hrs) Day Shifts / 96hrs Off Duty / (4x12hrs) Night Shifts');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function assert(value, message) { if (!value) throw new Error(message); }

async function run() {
  const root = createRoot(document.getElementById('root'));
  root.render(React.createElement(ShiftSystems));
  for (let i = 0; i < 200 && !document.querySelector('[title^="Blue Shift - Day"]'); i++) await wait(20);
  const expected = [
    ['Blue Shift', 'Yellow Shift'], ['Green Shift', 'Red Shift'],
    ['Yellow Shift', 'Blue Shift'], ['Red Shift', 'Green Shift']
  ];
  for (let day = 1; day <= 31; day++) {
    const [dayCrew, nightCrew] = expected[Math.floor((day % 16) / 4)];
    const badges = [...document.querySelectorAll('[data-calendar-container] [title]')];
    const findBadge = (crew, type) => badges.find(el => el.title.startsWith(`${crew} - ${type}\n`) && el.parentElement.parentElement.firstElementChild.textContent.trim() === String(day));
    const dayBadge = findBadge(dayCrew, 'Day');
    const nightBadge = findBadge(nightCrew, 'Night');
    assert(dayBadge && dayBadge.title.includes('07:00 - 19:00'), `Wrong day assignment on January ${day}`);
    assert(nightBadge && nightBadge.title.includes('19:00 - 07:00'), `Wrong night assignment on January ${day}`);
    assert(dayBadge.compareDocumentPosition(nightBadge) & Node.DOCUMENT_POSITION_FOLLOWING, `Wrong shift order on January ${day}`);
  }
  [...document.querySelectorAll('button')].find(button => button.textContent.includes('Previous')).click();
  await wait(100);
  const badges = [...document.querySelectorAll('[data-calendar-container] [title]')];
  const findDecember31 = (crew, type) => badges.find(el => el.title.startsWith(`${crew} - ${type}\n`) && el.parentElement.parentElement.firstElementChild.textContent.trim() === '31');
  assert(findDecember31('Blue Shift', 'Day')?.title.includes('07:00 - 19:00'), 'Blue day shift missing on December 31');
  assert(findDecember31('Yellow Shift', 'Night')?.title.includes('19:00 - 07:00'), 'Yellow night shift missing on December 31');
  root.unmount();
}
run().then(() => { document.body.dataset.result = 'pass'; }).catch(error => {
  document.body.dataset.result = 'fail';
  document.body.dataset.error = error.stack || String(error);
});
