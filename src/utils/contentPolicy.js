const AppError = require('./appError');

// A first line of defence against listings that advertise sexual services. A word list is easy to
// get around, so admins can also hide any listing.
const BANNED =
  /\b(sex|sexual|sexy|slut\w*|escorts?|prostitut\w*|porn\w*|nudes?|brothel|call ?girls?|happy ending)\b/i;

function assertAllowedContent(...texts) {
  if (texts.some((text) => typeof text === 'string' && BANNED.test(text))) {
    throw new AppError('This text is not allowed on Vistora. Please rephrase it.', 400);
  }
}

module.exports = { assertAllowedContent };
