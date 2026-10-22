import { getProvinceOptions, getDistrictOptions, getCommuneOptions, getVillageOptions, getLocationLabel } from '../data/cambodiaLocations.js';
export const locationFields = ['province_code', 'district_code', 'commune_code', 'village_code'];
export const emptyAddress = () => ({ label: '', recipient_name: '', phone: '', telegram_facebook: '', province_code: '', district_code: '', commune_code: '', village_code: '', address_detail: '' });
export function addressOptions(address) {
  const provinces = getProvinceOptions();
  const province = provinces.find(item => item.code === address.province_code);
  const districts = getDistrictOptions(province?.value);
  const district = districts.find(item => item.code === address.district_code);
  const communes = getCommuneOptions(province?.value, district?.value);
  const commune = communes.find(item => item.code === address.commune_code);
  return [provinces, districts, communes, getVillageOptions(province?.value, district?.value, commune?.value)];
}
export function changeAddressLocation(address, field, code) {
  const result = { ...address, [field]: code };
  locationFields.slice(locationFields.indexOf(field) + 1).forEach(key => { result[key] = ''; });
  return result;
}
export function addressLabels(address, lang) {
  return addressOptions(address).map((options, index) => getLocationLabel(options.find(option => option.code === address[locationFields[index]]), lang));
}
