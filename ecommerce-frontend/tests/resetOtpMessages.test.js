import test from 'node:test';
import assert from 'node:assert/strict';
import langData from '../src/lang.js';
import { formatResetCooldown, resetOtpMessage } from '../src/utils/resetOtpMessages.js';

for (const lang of ['EN', 'KH', 'CN']) {
  const t = langData[lang];
  const text = t.passwordResetMessages;
  test(`${lang}: initial send and resend preserve 0/1/2 remaining attempts`, () => {
    for (const count of [0, 1, 2]) {
      for (const operation of ['send', 'resend']) {
        assert.equal(resetOtpMessage(t, { message: `New code sent. You have ${count} attempt(s) left.` }, operation), text.newSentRemaining.replace('{count}', count));
        assert.equal(resetOtpMessage(t, { message: `Code sent. You have ${count} attempts left.` }, operation), text.sentRemaining.replace('{count}', count));
      }
    }
  });
  test(`${lang}: successful reset and send fallbacks are translated`, () => {
    assert.equal(resetOtpMessage(t, { message: 'Password reset successful' }, 'reset'), t.resetPasswordText.resetSuccess);
    assert.equal(resetOtpMessage(t, {}, 'resend'), t.resetPasswordText.newCodeSent);
    assert.equal(resetOtpMessage(t, {}, 'send'), t.forgotPasswordText.sent);
  });
  test(`${lang}: expected backend errors never display backend text`, () => {
    for (const [message, key] of [['Invalid reset code', 'invalidCode'], ['Reset code has expired', 'expiredCode'], ['Email not found or invalid', 'emailInvalid']]) {
      assert.equal(resetOtpMessage(t, { message }, 'reset', 400), text[key]);
    }
    for (const [field, expected] of [['email', text.emailInvalid], ['code', t.resetPasswordText.fullCode], ['password', text.passwordInvalid], ['password_confirmation', text.passwordInvalid]]) {
      assert.equal(resetOtpMessage(t, { message: 'Validation failed', errors: { [field]: ['Raw English validation'] } }, 'reset', 422), expected);
    }
    assert.equal(resetOtpMessage(t, { message: 'Validation failed' }, 'reset', 422), text.validationFailed);
  });
  test(`${lang}: server cooldown and time units are translated`, () => {
    for (const seconds of [0, 1, 59, 60, 125]) {
      assert.equal(resetOtpMessage(t, { message: 'You reached max attempts.', seconds_left: seconds }, 'resend', 429), text.limitWait.replace('{time}', formatResetCooldown(t, seconds)));
    }
    assert.equal(resetOtpMessage(t, {}, 'resend', 429), text.limit);
    assert.equal(formatResetCooldown(t, 125), text.minutesSeconds.replace('{minutes}', 2).replace('{seconds}', 5));
    assert.equal(formatResetCooldown(t, 5), text.seconds.replace('{seconds}', 5));
  });
  test(`${lang}: network and unexpected server failures use safe translated fallbacks`, () => {
    for (const [operation, expected] of [['send', t.forgotPasswordText.failed], ['resend', t.resetPasswordText.resendFailed], ['reset', t.resetPasswordText.resetFailed]]) {
      assert.equal(resetOtpMessage(t, { message: 'Internal server details' }, operation, 500), expected);
      assert.equal(resetOtpMessage(t, undefined, operation, 0), expected);
    }
  });
  test(`${lang}: all password reset translation groups have matching keys`, () => {
    for (const group of ['passwordResetMessages', 'forgotPasswordText', 'resetPasswordText']) {
      assert.deepEqual(Object.keys(t[group]).sort(), Object.keys(langData.EN[group]).sort());
      assert.ok(Object.values(t[group]).every(value => typeof value === 'string' && value.length > 0));
    }
  });
}

test('CN and KH use their own text rather than the EN fallback', () => {
  assert.equal(resetOtpMessage(langData.CN, { message: 'New code sent. You have 1 attempt(s) left.' }, 'resend'), '新的重置码已发送。剩余次数：1。');
  assert.equal(resetOtpMessage(langData.KH, { message: 'New code sent. You have 1 attempt(s) left.' }, 'resend'), 'បានផ្ញើលេខកូដថ្មី។ ចំនួនដងដែលនៅសល់៖ 1។');
});
