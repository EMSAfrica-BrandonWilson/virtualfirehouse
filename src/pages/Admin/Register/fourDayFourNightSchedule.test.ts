import test from 'node:test';
import assert from 'node:assert/strict';
import { fourDayFourNightAssignments, validFourShiftRotation } from './fourDayFourNightSchedule';

test('rotates four crews through day, four off dates, night and four off dates', () => {
  const crews = ['Blue Shift', 'Red Shift', 'Green Shift', 'Yellow Shift'];
  const expected = [
    ['Blue Shift', 'Green Shift'], ['Red Shift', 'Yellow Shift'],
    ['Green Shift', 'Blue Shift'], ['Yellow Shift', 'Red Shift']
  ];
  for (let day = -32; day < 64; day++) {
    const assignment = fourDayFourNightAssignments(day);
    const block = Math.floor((((day % 16) + 16) % 16) / 4);
    assert.deepEqual([crews[assignment.day], crews[assignment.night]], expected[block]);
    assert.notEqual(assignment.day, assignment.night);
  }
  for (let crew = 0; crew < 4; crew++) {
    const statuses = Array.from({ length: 16 }, (_, day) => {
      const assignment = fourDayFourNightAssignments(day);
      return assignment.day === crew ? 'D' : assignment.night === crew ? 'N' : '-';
    }).join('');
    assert.ok(['DDDD----NNNN----', '----DDDD----NNNN', 'NNNN----DDDD----', '----NNNN----DDDD'].includes(statuses));
  }
});

test('requires four distinct named crews and a complete rotation', () => {
  const names = ['Blue', 'Green', 'Red', 'Yellow'];
  const colors = ['#0000ff', '#008000', '#ff0000', '#ffff00'];
  assert.equal(validFourShiftRotation(4, [0, 2, 1, 3], names, colors), true);
  assert.equal(validFourShiftRotation(4, [0, 1, 2, 2], names, colors), false);
  assert.equal(validFourShiftRotation(4, [0, 1, 2, 4], names, colors), false);
  assert.equal(validFourShiftRotation(4, [0, 1, 2, 3], ['Blue', 'Blue', 'Red', 'Yellow'], colors), false);
  assert.equal(validFourShiftRotation(4, [0, 1, 2, 3], names, colors.slice(0, 3)), false);
});
