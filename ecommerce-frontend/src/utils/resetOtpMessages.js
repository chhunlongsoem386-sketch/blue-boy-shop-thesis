// Adapt the existing password-reset API without changing its response contract.
// Backend text is matched here only; expected errors never reach the UI verbatim.
export function formatResetCooldown(translations, value) {
  const total = Math.max(0, Math.ceil(Number(value) || 0));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  const text = translations.passwordResetMessages;
  return (minutes > 0 ? text.minutesSeconds : text.seconds)
    .replace("{minutes}", minutes)
    .replace("{seconds}", seconds);
}

export function resetOtpMessage(translations, data = {}, operation, errorStatus = null) {
  const text = translations.passwordResetMessages;
  const forgot = translations.forgotPasswordText;
  const reset = translations.resetPasswordText;
  const message = typeof data?.message === "string" ? data.message : "";

  if (errorStatus === null) {
    if (operation === "reset") return reset.resetSuccess;
    const sent = /^(New code|Code) sent\. You have (\d+) attempt(?:\(s\)|s)? left\.$/.exec(message);
    if (sent) {
      return (sent[1] === "New code" ? text.newSentRemaining : text.sentRemaining)
        .replace("{count}", Number(sent[2]));
    }
    return operation === "resend" ? reset.newCodeSent : forgot.sent;
  }

  if (errorStatus === 429) {
    const seconds = Number(data?.seconds_left);
    return Number.isFinite(seconds) && seconds >= 0
      ? text.limitWait.replace("{time}", formatResetCooldown(translations, seconds))
      : text.limit;
  }
  if (message === "Email not found or invalid") return text.emailInvalid;
  if (message === "Invalid reset code") return text.invalidCode;
  if (message === "Reset code has expired") return text.expiredCode;

  // Laravel validation returns field names plus English messages. Translate by
  // the first failing field rather than exposing those message strings.
  const field = Object.keys(data?.errors || {})[0];
  if (field === "email") return text.emailInvalid;
  if (field === "code") return reset.fullCode;
  if (field === "password" || field === "password_confirmation") return text.passwordInvalid;
  if (errorStatus === 422) return text.validationFailed;
  if (operation === "reset") return reset.resetFailed;
  return operation === "resend" ? reset.resendFailed : forgot.failed;
}
