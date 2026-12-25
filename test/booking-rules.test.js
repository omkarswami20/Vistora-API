const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { countNights, nextStatus, today } = require('../src/modules/bookings/booking.rules');

const now = new Date('2026-06-10T12:00:00Z');

describe('bookings: rules', () => {
  it('counts nights and refuses past, empty and over-long stays', () => {
    assert.equal(countNights('2026-06-10', '2026-06-13', now), 3);
    assert.throws(() => countNights('2026-06-09', '2026-06-12', now), /past/);
    assert.throws(() => countNights('2026-06-12', '2026-06-12', now), /after check-in/);
    assert.throws(() => countNights('2026-06-12', '2026-08-12', now), /at most 30/);
  });

  it('uses the Indian calendar day', () => {
    assert.equal(today(new Date('2026-06-10T20:00:00Z')), '2026-06-11');
  });

  it('allows only the listed status changes', () => {
    const booking = { status: 'PENDING', check_in: '2026-07-01' };
    assert.equal(nextStatus(booking, 'confirm', 'HOST', now), 'CONFIRMED');
    assert.equal(nextStatus(booking, 'cancel', 'GUEST', now), 'CANCELLED');
    assert.throws(() => nextStatus(booking, 'confirm', 'GUEST', now), /Only the property owner/);
    assert.throws(
      () => nextStatus({ ...booking, status: 'REJECTED' }, 'confirm', 'HOST', now),
      /cannot be changed/,
    );
    assert.throws(
      () => nextStatus({ ...booking, check_in: '2026-06-01' }, 'cancel', 'GUEST', now),
      /already started/,
    );
  });
});
