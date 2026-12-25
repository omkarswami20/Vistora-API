const AppError = require('../../utils/appError');

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_NIGHTS = 30;

// Who may move a booking from which status to which. Anything not listed is refused.
const TRANSITIONS = {
  confirm: { from: ['PENDING'], to: 'CONFIRMED', by: ['HOST'] },
  reject: { from: ['PENDING'], to: 'REJECTED', by: ['HOST'] },
  cancel: { from: ['PENDING', 'CONFIRMED'], to: 'CANCELLED', by: ['GUEST', 'HOST'] },
};

// Today in India (the product's market) as YYYY-MM-DD.
const today = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);

function countNights(checkIn, checkOut, now) {
  const nights = Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / DAY_MS);
  if (checkIn < today(now)) throw new AppError('Check-in cannot be in the past', 400);
  if (nights < 1) throw new AppError('Check-out must be after check-in', 400);
  if (nights > MAX_NIGHTS) throw new AppError(`A stay can be at most ${MAX_NIGHTS} nights`, 400);
  return nights;
}

function nextStatus(booking, action, role, now) {
  const rule = TRANSITIONS[action];
  if (!rule.by.includes(role)) {
    throw new AppError(`Only the property owner can ${action} a booking`, 403);
  }
  if (!rule.from.includes(booking.status)) {
    throw new AppError(`A ${booking.status.toLowerCase()} booking cannot be changed this way`, 409);
  }
  if (booking.check_in < today(now)) {
    throw new AppError('This stay has already started', 409);
  }
  return rule.to;
}

module.exports = { countNights, nextStatus, today };
