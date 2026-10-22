// Short-lived browser memory only: never persist passwords or challenge tokens.
let pending = null;
export const getPendingRegistration = () => pending;
export const clearPendingRegistration = () => { pending = null; };
export const setPendingRegistration = (data, email) => {
  pending = {
    token: data.challenge_token,
    email,
    resendAt: Date.now() + (data.retry_after || 60) * 1000,
    deliveryFailed: data.code === 'verificationDeliveryFailed',
  };
  return pending;
};
