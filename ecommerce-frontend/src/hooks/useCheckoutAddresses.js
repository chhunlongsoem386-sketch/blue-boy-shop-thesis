import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { preferredCheckoutAddress, persistCheckoutAddress, selectedCheckoutAddressId } from '../utils/checkoutAddresses';

// Only an account-scoped ID is persisted. Always re-read address details from the API.
export default function useCheckoutAddresses(mode = 'checkout') {
  const token = localStorage.getItem('token');
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let ignore = false;
    Promise.all([axios.get('/me'), axios.get('/me/addresses')]).then(([account, response]) => {
      if (ignore || token !== localStorage.getItem('token')) return;
      if (account.data?.role !== 'customer') {
        setResult({ token, attempt, mode, error: true });
        return;
      }
      const addresses = Array.isArray(response.data.addresses) ? response.data.addresses : [];
      const selected = mode === 'checkout' ? preferredCheckoutAddress(addresses, account.data.id) : null;
      const explicitId = mode === 'checkout' ? selectedCheckoutAddressId(account.data.id) : null;
      if (explicitId != null && !addresses.some(address => String(address.id) === String(explicitId))) {
        persistCheckoutAddress(account.data.id, null);
      }
      setResult({ token, attempt, mode, user: account.data, addresses, selected });
    }).catch(() => {
      if (!ignore && token === localStorage.getItem('token')) setResult({ token, attempt, mode, error: true });
    });
    return () => { ignore = true; };
  }, [token, attempt, mode]);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  const current = result?.token === token && result?.attempt === attempt && result?.mode === mode ? result : null;
  return { user: current?.user, addresses: current?.addresses || [], selected: current?.selected,
    ready: Boolean(current && !current.error), error: Boolean(current?.error), retry };
}
