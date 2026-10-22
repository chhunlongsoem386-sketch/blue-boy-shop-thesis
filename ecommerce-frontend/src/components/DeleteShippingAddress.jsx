import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import ProfileActionModal from './ProfileActionModal';

export default function DeleteShippingAddress({ address, t, disabled, onDeleted, portalContainer }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const trigger = useRef(null), alive = useRef(true), flight = useRef(false);
  const session = useRef(localStorage.getItem('token'));
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const remove = async () => {
    if (flight.current) return;
    flight.current = true; setBusy(true); setError('');
    const valid = () => alive.current && session.current === localStorage.getItem('token');
    try {
      await axios.delete(`/me/addresses/${address.id}`);
      if (valid()) { setOpen(false); onDeleted(); }
    } catch (failure) {
      if (valid()) setError(['invalid', 'hierarchy', 'limit', 'limited'].includes(failure.response?.data?.code) ? failure.response.data.code : 'failed');
    } finally { flight.current = false; if (alive.current) setBusy(false); }
  };
  return <>
    <button ref={trigger} type="button" className="shipping-address-secondary shipping-address-delete" disabled={disabled || busy} onClick={() => { setError(''); setOpen(true); }}>{t.savedAddresses.delete}</button>
    {open && <ProfileActionModal title={t.savedAddresses.delete} closeLabel={t.close} busy={busy} portalContainer={portalContainer} returnFocus={() => trigger.current} onClose={() => { if (!flight.current) setOpen(false); }}>
      <p>{t.savedAddresses.confirmDelete.replace('{label}', address.recipient_name)}</p>
      <div className="shipping-address-management-actions">
        <button type="button" className="shipping-address-secondary shipping-address-delete" disabled={busy} onClick={remove}>{t.savedAddresses.delete}</button>
        <button type="button" data-modal-initial className="shipping-address-secondary" disabled={busy} onClick={() => setOpen(false)}>{t.savedAddresses.cancel}</button>
      </div>
      {error && <p role="alert" className="shipping-address-error">{t.savedAddresses[error]}</p>}
    </ProfileActionModal>}
  </>;
}
