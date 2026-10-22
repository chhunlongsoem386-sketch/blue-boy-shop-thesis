// Only these backend messages are safe to display. Store their stable keys so
// an existing failure follows language changes without repeating its request.
export const safeLinkErrors = new Map([
  ["Invalid email or password.", "telegramLinkInvalidCredentials"],
  ["Telegram session could not be verified. Reopen the Mini App.", "telegramSessionUnverified"],
  ["A customer account is required.", "telegramCustomerRequired"],
  ["This Telegram account is already linked.", "telegramAlreadyLinked"],
  ["This BBS account is already linked to another Telegram account.", "telegramBbsAlreadyLinked"],
  ["Too many attempts. Please try again later.", "rateLimited"],
]);

export const connectTelegramAccount = (api, initData, email, password) => api.post("/telegram-mini-app/link-existing", {
  init_data: initData, email: email.trim(), password,
});
