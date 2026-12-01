// Public activation verification: 5 attempts per registration ID and 100 per address in 15 minutes.
const { createLimiter } = require("./perIdRateLimit");

const activationRateLimit = createLimiter({
  maxPerId: 5,
  maxPerAddress: 100,
  message: "Too many activation verification attempts. Please try again later.",
});

module.exports = { activationRateLimit };
