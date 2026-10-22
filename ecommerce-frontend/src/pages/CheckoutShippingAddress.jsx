import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import langData from '../lang';
import useCheckoutAddresses from '../hooks/useCheckoutAddresses';
import DeleteShippingAddress from '../components/DeleteShippingAddress';
import ShippingAddressDetails from '../components/ShippingAddressDetails';
import CheckoutLocationPicker from '../components/CheckoutLocationPicker';
import { emptyAddress, locationFields } from '../utils/customerAddresses';
import { nationalAddressPhone, persistCheckoutAddress, savedAddressCheckoutFields } from '../utils/checkoutAddresses';
import { useTelegramTheme } from '../context/telegramTheme';
import './telegram-mini-app.css';
import './checkout-address.css';

function AddressPage({ title, back, t, children, editor = false, management = false, headerAction = null, telegramProfile = false, rootRef }) {
  const heading = useRef(null);
  const { theme } = useTelegramTheme();
  useEffect(() => { heading.current?.focus(); }, [title]);
  return <main ref={rootRef} data-telegram-theme={telegramProfile ? theme : undefined} className={`${telegramProfile ? 'telegram-mini-app telegram-profile-address ' : ''}shipping-address-page${editor ? ' shipping-address-editor' : ''}${management ? ' shipping-address-management-page' : ''}`}>
    <header className={`shipping-address-header${management ? ' shipping-address-header--management' : ''}`}><Link to={back} aria-label={t.shippingAddressFlow.back}><i className="bi bi-arrow-left" aria-hidden="true" /></Link>
      <h1 ref={heading} tabIndex={-1}>{title}</h1>{headerAction}</header>
    {children}
  </main>;
}
function LoadingAddresses({ book, t }) {
  return book.error ? <div className="shipping-address-panel" role="alert"><p>{t.savedAddresses.loadFailed}</p><button className="shipping-address-secondary" type="button" onClick={book.retry}>{t.savedAddresses.retry}</button></div> : <p role="status">{t.loading}</p>;
}

export function CheckoutShippingAddress({ lang, mode = 'checkout' }) {
  const t = langData[lang] || langData.EN;
  const text = t.shippingAddressFlow;
  const profile = mode === 'profile' || mode === 'telegram-profile';
  const telegramProfile = mode === 'telegram-profile';
  const portalRoot = useRef(null);
  const base = telegramProfile ? '/telegram-app/profile/addresses' : profile ? '/my-profile/addresses' : '/checkout/shipping-address';
  const book = useCheckoutAddresses(mode);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const flight = useRef(false), alive = useRef(true);
  const session = useRef(localStorage.getItem('token'));
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const manage = async (address) => {
    if (flight.current) return;
    flight.current = true; setBusy(true); setFailure('');
    const valid = () => alive.current && session.current === localStorage.getItem('token');
    try {
      await axios.post(`/me/addresses/${address.id}/default`, {});
      if (!valid()) return;
      book.retry();
    } catch (error) {
      if (valid()) setFailure(['invalid', 'hierarchy', 'limit', 'limited'].includes(error.response?.data?.code) ? error.response.data.code : 'failed');
    } finally { flight.current = false; if (alive.current) setBusy(false); }
  };
  const select = address => {
    persistCheckoutAddress(book.user.id, address.id);
    navigate('/checkout', { replace: true });
  };
  const canAddAddress = book.ready && book.addresses.length < 10;
  return <AddressPage rootRef={portalRoot} title={profile ? t.savedAddresses.title : text.title} back={telegramProfile ? '/telegram-app/profile' : profile ? '/my-profile' : '/checkout'} t={t} management={profile} telegramProfile={telegramProfile}
    headerAction={profile && canAddAddress ? <Link className="shipping-address-primary shipping-address-header-action" to={`${base}/new`}>{t.savedAddresses.add}</Link> : null}>
    {!book.ready ? <LoadingAddresses book={book} t={t} /> : <>
      {!profile && <p className="shipping-address-muted">{text.choose}</p>}
      {!book.addresses.length && <div className="shipping-address-panel shipping-address-empty"><i className="bi bi-geo-alt" aria-hidden="true" /><h2>{t.savedAddresses.empty}</h2>{!profile && <p>{text.required}</p>}</div>}
      <div className="shipping-address-list">
        {book.addresses.map(address => {
          const selected = address.id === book.selected?.id;
          const usable = Boolean(savedAddressCheckoutFields(address));
          return <article className={`shipping-address-card${selected ? ' is-selected' : ''}${profile ? ' shipping-address-card--management' : ''}${profile && address.is_default ? ' is-default' : ''}`} key={address.id}>
            {profile && <Link className="shipping-address-edit" to={`${base}/${address.id}/edit`} aria-label={`${t.savedAddresses.edit}: ${address.recipient_name} — ${address.phone}`}><i className="bi bi-pencil" aria-hidden="true" /></Link>}
            {profile ? <div className="shipping-address-management-body">
              <ShippingAddressDetails address={address} t={t} lang={lang} management />
              <div className="shipping-address-management-actions">
                {!address.is_default && <button type="button" className="shipping-address-secondary" disabled={busy} onClick={() => manage(address)}>{t.savedAddresses.setDefault}</button>}
                <DeleteShippingAddress address={address} t={t} disabled={busy} onDeleted={book.retry} portalContainer={telegramProfile ? portalRoot : undefined} />
              </div>
            </div> : <button type="button" className="shipping-address-select" aria-pressed={selected} disabled={!usable} onClick={() => select(address)}>
              <ShippingAddressDetails address={address} t={t} lang={lang} />
              {selected && <span className="shipping-address-selection"><i className="bi bi-check-circle-fill" aria-hidden="true" /> {text.selected}</span>}
              {!usable && <span className="shipping-address-error">{t.savedAddresses.unavailable}</span>}
            </button>}
            {!profile && <Link className="shipping-address-edit" to={`${base}/${address.id}/edit`} aria-label={`${t.savedAddresses.edit}: ${address.recipient_name} — ${address.phone}`}><i className="bi bi-pencil" aria-hidden="true" /></Link>}
          </article>;
        })}
      </div>
      <div className="shipping-address-actions">
        {book.addresses.length >= 10 ? <p>{t.savedAddresses.limit}</p> : !profile && <Link className="shipping-address-primary" to={`${base}/new`}><i className="bi bi-plus-lg" aria-hidden="true" /> {text.create}</Link>}
      </div>
    </>}
    {failure && <p role="alert" className="shipping-address-error">{t.savedAddresses[failure]}</p>}
  </AddressPage>;
}

function AddressForm({ address, book, t, lang, mode, portalContainer }) {
  const profile = mode === 'profile' || mode === 'telegram-profile';
  const telegramProfile = mode === 'telegram-profile';
  const base = mode === 'telegram-profile' ? '/telegram-app/profile/addresses' : profile ? '/my-profile/addresses' : '/checkout/shipping-address';
  const navigate = useNavigate();
  const text = t.shippingAddressFlow;
  const initial = { ...emptyAddress(), ...address, phone: nationalAddressPhone(address?.phone) };
  const [form, setForm] = useState(initial);
  const [makeDefault, setMakeDefault] = useState(Boolean(address?.is_default));
  const [busy, setBusy] = useState(false);
  const [savedReview, setSavedReview] = useState(false);
  const [failure, setFailure] = useState('');
  const [invalid, setInvalid] = useState([]);
  const errorRef = useRef(null);
  const alive = useRef(true), flight = useRef(false), savedId = useRef(address?.id || null);
  const session = useRef(localStorage.getItem('token'));
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { if (failure) errorRef.current?.focus(); }, [failure]);
  const validSession = () => alive.current && session.current === localStorage.getItem('token');
  const field = (name, required, maxLength, autoComplete = 'off') => <div>
    <label htmlFor={`shipping-${name}`}>{t.savedAddresses[name]}{required ? ' *' : ''}</label>
    <input id={`shipping-${name}`} required={required} maxLength={maxLength} autoComplete={autoComplete} value={form[name]} aria-invalid={invalid.includes(name) || undefined} aria-describedby={invalid.includes(name) ? `shipping-${name}-error` : undefined} onChange={event => setForm({ ...form, [name]: event.target.value })} />
    {invalid.includes(name) && <small id={`shipping-${name}-error`} className="shipping-address-error">{t.addressPolish.checkField}</small>}
  </div>;
  const submit = async event => {
    event.preventDefault();
    if (flight.current) return;
    setFailure(''); setInvalid([]);
    const payload = Object.fromEntries(Object.keys(emptyAddress()).map(key => [key, String(form[key] || '').trim()]));
    // The API still requires a label; preserve historical labels and the existing create default.
    payload.label = address ? address.label : 'Home';
    payload.phone = `+855${nationalAddressPhone(form.phone)}`;
    if (!savedAddressCheckoutFields({ ...payload })) {
      setInvalid(locationFields); setFailure('hierarchy'); return;
    }
    flight.current = true; setBusy(true);
    try {
      // Remember a successful create before attempting the separate default request.
      const response = savedId.current ? await axios.patch(`/me/addresses/${savedId.current}`, payload) : await axios.post('/me/addresses', payload);
      if (!validSession()) return;
      const addresses = response.data.addresses || [];
      const saved = savedId.current ? addresses.find(item => String(item.id) === String(savedId.current))
        : addresses.find(item => !book.addresses.some(previous => previous.id === item.id) && Object.keys(payload).every(key => String(item[key] || '') === payload[key]));
      if (!saved) {
        // A successful response without an identifiable record must not be resubmitted as a create.
        setSavedReview(true);
        setFailure('savedReview');
        return;
      }
      savedId.current = saved.id;
      if (makeDefault && !saved.is_default) {
        try { await axios.post(`/me/addresses/${saved.id}/default`, {}); }
        catch { if (validSession()) setFailure('defaultFailed'); return; }
      }
      if (!validSession()) return;
      if (profile) navigate(base, { replace: true });
      else if (!address || address.id === book.selected?.id) {
        persistCheckoutAddress(book.user.id, saved.id);
        navigate('/checkout', { replace: true });
      } else navigate('/checkout/shipping-address', { replace: true });
    } catch (error) {
      if (!validSession()) return;
      const data = error.response?.data || {};
      setInvalid(Array.isArray(data.fields) ? data.fields : []);
      setFailure(['invalid', 'hierarchy', 'limit', 'limited'].includes(data.code) ? data.code : 'failed');
    } finally {
      flight.current = false;
      if (alive.current) setBusy(false);
    }
  };
  return <form className="shipping-address-form" onSubmit={submit} aria-busy={busy}>
    <fieldset disabled={busy || savedReview} className="shipping-address-panel">
      <legend>{text.addressInformation}</legend>
      <CheckoutLocationPicker value={form} onChange={setForm} t={t} lang={lang} invalid={locationFields.some(key => invalid.includes(key))} disabled={busy} portalContainer={telegramProfile ? portalContainer : undefined} />
      {locationFields.some(key => invalid.includes(key)) && <small className="shipping-address-error">{t.savedAddresses.hierarchy}</small>}
      <label htmlFor="shipping-address_detail">{t.savedAddresses.address_detail}</label>
      <textarea rows={2} id="shipping-address_detail" maxLength={2000} value={form.address_detail} aria-invalid={invalid.includes('address_detail') || undefined} onChange={event => setForm({ ...form, address_detail: event.target.value })} />
    </fieldset>
    <fieldset disabled={busy || savedReview} className="shipping-address-panel">
      <legend>{text.recipientInformation}</legend>
      {field('recipient_name', true, 255, 'name')}
      <label htmlFor="shipping-phone">{t.phoneNumber} *</label>
      <div className="shipping-address-phone"><span aria-hidden="true">+855</span><input id="shipping-phone" type="tel" inputMode="numeric" autoComplete="tel-national" required pattern="[1-9][0-9]{7,8}" maxLength={16}
        value={form.phone} aria-invalid={invalid.includes('phone') || undefined} aria-describedby={invalid.includes('phone') ? "shipping-phone-hint shipping-phone-error" : "shipping-phone-hint"} onChange={event => setForm({ ...form, phone: nationalAddressPhone(event.target.value) })} /></div>
      {invalid.includes('phone') && <small id="shipping-phone-error" className="shipping-address-error">{t.addressPolish.phoneError}</small>}
      <small id="shipping-phone-hint" className="shipping-address-muted">{text.phoneHint}</small>
      {field('telegram_facebook', false, 50)}
      <label className="shipping-address-default"><span>{t.savedAddresses.setDefault}</span><input type="checkbox" checked={makeDefault} disabled={Boolean(address?.is_default)} onChange={event => setMakeDefault(event.target.checked)} /></label>
    </fieldset>
    {failure && <div ref={errorRef} tabIndex={-1} role="alert" id="shipping-address-error" className="shipping-address-error">{text[failure] || t.savedAddresses[failure]}</div>}
    {profile && address && <div className="shipping-address-editor-delete"><DeleteShippingAddress address={address} t={t} disabled={busy} onDeleted={() => navigate(base, { replace: true })} portalContainer={portalContainer} /></div>}
    <div className="shipping-address-actions">
      {savedReview ? <Link className="shipping-address-primary" to={base}>{text.title}</Link>
        : <button type="submit" className="shipping-address-primary" disabled={busy}>{busy ? t.customerPassword.working : address ? t.addressPolish.saveChanges : t.savedAddresses.save}</button>}
    </div>
  </form>;
}

export function CheckoutShippingAddressEditor({ lang, mode = 'checkout' }) {
  const { id } = useParams();
  const profile = mode === 'profile' || mode === 'telegram-profile';
  const telegramProfile = mode === 'telegram-profile';
  const portalRoot = useRef(null);
  const base = telegramProfile ? '/telegram-app/profile/addresses' : profile ? '/my-profile/addresses' : '/checkout/shipping-address';
  const book = useCheckoutAddresses(mode);
  const t = langData[lang] || langData.EN;
  const address = id ? book.addresses.find(item => String(item.id) === id) : null;
  return <AddressPage rootRef={portalRoot} editor title={id ? t.shippingAddressFlow.edit : t.addressPolish.create} back={base} t={t} telegramProfile={telegramProfile}>
    {!book.ready ? <LoadingAddresses book={book} t={t} />
      : id && !address ? <p role="alert">{t.shippingAddressFlow.notFound}</p>
      : !id && book.addresses.length >= 10 ? <p role="alert">{t.savedAddresses.limit}</p>
      : <AddressForm key={`${mode}:${book.user.id}:${id || 'new'}`} address={address} book={book} t={t} lang={lang} mode={mode} portalContainer={telegramProfile ? portalRoot : undefined} />}
  </AddressPage>;
}
