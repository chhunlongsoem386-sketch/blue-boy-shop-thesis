import { useRef, useState } from 'react';
import ProfileActionModal from './ProfileActionModal';
import { addressLabels, addressOptions, changeAddressLocation, locationFields } from '../utils/customerAddresses';
import { getLocationLabel } from '../data/cambodiaLocations';

function LocationSteps({ value, onChange, t, lang, onClose, portalContainer }) {
  const [draft, setDraft] = useState(value);
  const [step, setStep] = useState(0);
  const heading = useRef(null);
  const labels = [t.province, t.districtKhan, t.communeSangkat, t.village];
  const options = addressOptions(draft)[step];
  const choose = (option) => {
    const next = changeAddressLocation(draft, locationFields[step], option.code);
    if (step === 3) { onChange(next); onClose(); }
    else { setDraft(next); setStep(step + 1); heading.current?.focus(); }
  };
  return <ProfileActionModal title={t.shippingAddressFlow.selectLocation} closeLabel={t.close} onClose={onClose} portalContainer={portalContainer}>
    <div className="shipping-location-picker">
      <nav aria-label={t.shippingAddressFlow.selectLocation} className="shipping-location-steps">
        {labels.map((label, index) => <button key={label} type="button" aria-current={step === index ? 'step' : undefined}
          disabled={index > 0 && !draft[locationFields[index - 1]]} onClick={() => setStep(index)}>{label}</button>)}
      </nav>
      <h3 ref={heading} tabIndex={-1}>{labels[step]}</h3>
      <div className="shipping-location-options">
        {options.map(option => <button key={option.code} type="button" aria-pressed={draft[locationFields[step]] === option.code} onClick={() => choose(option)}>
          <span>{getLocationLabel(option, lang)}</span><i className={`bi ${draft[locationFields[step]] === option.code ? 'bi-check-circle-fill' : 'bi-chevron-right'}`} aria-hidden="true" />
        </button>)}
      </div>
    </div>
  </ProfileActionModal>;
}

export default function CheckoutLocationPicker({ value, onChange, t, lang, invalid, disabled, portalContainer, errorId = 'shipping-address-error' }) {
  const [open, setOpen] = useState(false);
  const labels = addressLabels(value, lang);
  return <div>
    <label id="shipping-location-label">{t.shippingAddressFlow.addressInformation} *</label>
    <button className="shipping-location-trigger" type="button" disabled={disabled} aria-labelledby="shipping-location-label shipping-location-value"
      aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined} onClick={() => setOpen(true)}>
      <span id="shipping-location-value">{labels.every(Boolean) ? labels.join(' / ') : t.shippingAddressFlow.selectLocation}</span><i className="bi bi-chevron-right" aria-hidden="true" />
    </button>
    {open && !disabled && <LocationSteps value={value} onChange={onChange} t={t} lang={lang} portalContainer={portalContainer} onClose={() => setOpen(false)} />}
  </div>;
}
