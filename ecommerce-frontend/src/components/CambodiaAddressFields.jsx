import { getLocationLabel } from '../data/cambodiaLocations';
import { addressOptions, changeAddressLocation, locationFields } from '../utils/customerAddresses';
export default function CambodiaAddressFields({ value, onChange, t, lang, disabled, fields = [] }) {
  const labels = [t.province, t.districtKhan, t.communeSangkat, t.village];
  const placeholders = [t.selectProvince, t.selectDistrictKhan, t.selectCommuneSangkat, t.selectVillage];
  return addressOptions(value).map((options, index) => <div key={locationFields[index]}>
    <label htmlFor={`saved-${locationFields[index]}`}>{labels[index]}</label>
    <select id={`saved-${locationFields[index]}`} required disabled={disabled || (index > 0 && !value[locationFields[index - 1]])} value={value[locationFields[index]]} aria-invalid={fields.includes(locationFields[index]) || undefined} aria-describedby={fields.includes(locationFields[index]) ? 'saved-address-error' : undefined} onChange={event => onChange(changeAddressLocation(value, locationFields[index], event.target.value))}>
      <option value="">{placeholders[index]}</option>
      {options.map(option => <option key={option.code} value={option.code}>{getLocationLabel(option, lang)}</option>)}
    </select>
  </div>);
}
