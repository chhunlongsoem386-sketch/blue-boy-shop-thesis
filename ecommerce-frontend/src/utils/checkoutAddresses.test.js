import { expect, it } from 'vitest';
import { normalizeCheckoutPhoneForOrder, savedAddressCheckoutFields } from './checkoutAddresses';
it.each(['879273866', '0879273866', '087 927-3866', ' 87-927 3866', ''])('preserves exact existing website phone output for %j', value => {
  const digits = value.replace(/\D/g, '');
  expect(normalizeCheckoutPhoneForOrder(value)).toBe(digits.startsWith('0') ? digits : `0${digits}`);
});
it('maps saved +855 address through existing mapping then national normalization', () => {
  const fields = savedAddressCheckoutFields({ phone: '+855879273866', province_code: '01', district_code: '0102', commune_code: '010201', village_code: '01020101' });
  expect(normalizeCheckoutPhoneForOrder(fields.customer_phone)).toBe('0879273866');
});
