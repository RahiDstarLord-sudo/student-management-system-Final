// Public registration submission: 5 attempts per registration ID and 100 per address in 15 minutes.
const { createLimiter } = require("./perIdRateLimit");

const registrationRateLimit = createLimiter({
  maxPerId: 5,
  maxPerAddress: 100,
  message: "Too many registration attempts. Please try again later.",
});

module.exports = { registrationRateLimit };
