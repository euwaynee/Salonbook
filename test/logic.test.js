const { test } = require('node:test');
const assert = require('node:assert/strict');
const { stripDays, todayLine, pickDesign, startView } = require('../public/booking-logic');

const H = { 0: null, 1: ['09:00', '17:00'], 2: ['09:00', '17:00'], 3: ['09:00', '17:00'], 4: ['09:00', '17:00'], 5: ['09:00', '17:00'], 6: ['09:00', '14:00'] };

test('date strip: fourteen days across the new year with holidays and Sundays closed', () => {
  const d = stripDays('2026-12-28', H, [{ start: '2026-12-31', end: '2027-01-01' }]);
  assert.equal(d.length, 14);
  assert.equal(d[13].date, '2027-01-10');
  assert.deepEqual(d.slice(2, 7).map((x) => x.closed), [false, true, true, false, true]);
  assert.deepEqual(d[0], { date: '2026-12-28', dow: 'Mon', day: 28, month: 'December', closed: false });
});

test('date strip: no hours at all means every day closed', () => {
  assert.ok(stripDays('2026-12-28', {}, []).every((x) => x.closed));
});

test('today line', () => {
  assert.equal(todayLine('2026-12-28', H, []), 'Open today 9:00 AM to 5:00 PM');
  assert.equal(todayLine('2026-12-27', H, []), 'Closed today');
  assert.equal(todayLine('2026-12-28', H, [{ start: '2026-12-28', end: '2026-12-28' }]), 'Closed today');
});

test('design choice: saved, previewed, or unknown', () => {
  assert.deepEqual(pickDesign('studio', ''), { design: 'studio', preview: false });
  assert.deepEqual(pickDesign('studio', '?design=express'), { design: 'express', preview: true });
  assert.deepEqual(pickDesign('neon', '?design=<x>'), { design: 'classic', preview: false });
});

test('return links go to the status screen', () => {
  assert.equal(startView('?code=AB12CD&mmg=failed'), 'status');
  assert.equal(startView('?design=studio'), 'flow');
});

test('a step is only reachable once its choices are made', () => {
  const { reachableStep } = require('../public/booking-logic');
  assert.equal(reachableStep(3, { service: null, time: '' }), 1);
  assert.equal(reachableStep(3, { service: { id: 1 }, time: '' }), 2);
  assert.equal(reachableStep(3, { service: { id: 1 }, time: '09:00' }), 3);
  assert.equal(reachableStep(1, { service: { id: 1 }, time: '09:00' }), 1);
});
