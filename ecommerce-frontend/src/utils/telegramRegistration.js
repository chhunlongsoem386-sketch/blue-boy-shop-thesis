import axios from "axios";

// Public registration must not inherit a BBS bearer or website 401 redirects.
export const registrationApi = () => axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
export const validRegistrationEmail = email => email.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
export const validRegistrationChallenge = data => typeof data?.challenge_token === "string"
  && /^[a-f0-9]{64}$/.test(data.challenge_token)
  && Number.isFinite(data.retry_after) && data.retry_after >= 0;

const errors = new Set([
  "verificationEmailTaken", "verificationRegistrationInvalid", "verificationDeliveryFailed",
  "verificationInvalidCode", "verificationExpired", "verificationAttemptsExceeded",
  "verificationCooldown", "verificationRateLimited", "verificationEmailInvalid",
]);
export const registrationError = failure => errors.has(failure.response?.data?.code)
  ? failure.response.data.code : failure.response?.status === 429 ? "verificationRateLimited" : "verificationRequestFailed";

// Presentation hints only. Entry still validates the launch and checks the link.
export const connectExistingHint = { telegramConnectExisting: true };
