import test from 'node:test';
import assert from 'node:assert/strict';
import { savedAddressCheckoutFields, hasCheckoutAddressDraft, findCheckoutVillage } from '../src/utils/checkoutAddresses.js';
import { addressOptions } from '../src/utils/customerAddresses.js';
import { getLocationLabel } from '../src/data/cambodiaLocations.js';
import lang from '../src/lang.js';
const address={id:1,label:'Home',recipient_name:'Recipient',phone:'+85512345678',telegram_facebook:'contact',province_code:'01',district_code:'0102',commune_code:'010201',village_code:'01020101',address_detail:'Near school',is_default:true};
test('maps codes/contact without address IDs; edits and shipping choices remain independent',()=>{
 const original=structuredClone(address),fields=savedAddressCheckoutFields(address);
 assert.deepEqual(fields,{customer_name:'Recipient',customer_phone:'12345678',telegram_number:'contact',province:'Banteay Meanchey',district_khan:addressOptions(address)[1].find(x=>x.code==='0102').value,commune_sangkat:'Banteay Neang Commune',village:'Ou Thum',address_detail:'Near school'});
 const form={...fields,customer_email:'current@example.test',shipping_method:'J&T Express',delivery_location:'Branch',delivery_note:'Note',payment_method:'aba'};
 const next={...form,...savedAddressCheckoutFields({...address,recipient_name:'Other'})};
 for(const key of ['customer_email','shipping_method','delivery_location','delivery_note','payment_method'])assert.equal(next[key],form[key]);
 next.village='Different village';assert.deepEqual(address,original);
 assert.equal('customer_address_id' in next,false);assert.equal('id' in next,false);
});
test('rejects unresolved hierarchy instead of partially overwriting checkout',()=>{
 assert.equal(savedAddressCheckoutFields({...address,province_code:'02'}),null);
 assert.equal(savedAddressCheckoutFields({...address,village_code:'missing'}),null);
});
test('preserves existing drafts but permits default prefill after account-name defaults',()=>{
 assert.equal(hasCheckoutAddressDraft({customer_name:'Account',customer_email:'old@example.test'},{name:'Account'}),false);
 for(const field of ['customer_phone','telegram_number','province','district_khan','commune_sangkat','village','address_detail'])assert.equal(hasCheckoutAddressDraft({[field]:'entered'},{}),true);
 assert.equal(hasCheckoutAddressDraft({customer_name:'Recipient'},{name:'Account'}),true);
});
test('ambiguous village values preserve the exact saved Khmer village',()=>{
 const saved={...address,province_code:'03',district_code:'0302',commune_code:'030208',village_code:'03020809'};
 const fields=savedAddressCheckoutFields(saved),options=addressOptions(saved)[3];
 assert.equal(fields.village,'code:03020809');
 assert.equal(getLocationLabel(findCheckoutVillage(options,fields.village),'KH'),'តាប៉ាង២');
 assert.equal(findCheckoutVillage(options,'Ta Pang 1').code,'03020808');
});
test('language switching changes labels only, not codes or saved data',()=>{
 const fields=savedAddressCheckoutFields(address),options=addressOptions(address);
 for(const locale of ['EN','KH','CN']){
  assert.ok(getLocationLabel(findCheckoutVillage(options[3],fields.village),locale));
  assert.deepEqual(Object.keys(lang[locale].checkoutSavedAddress),Object.keys(lang.EN.checkoutSavedAddress));
 }
 assert.equal(getLocationLabel(findCheckoutVillage(options[3],fields.village),'KH'),'អូរធំ');
 assert.equal(address.village_code,'01020101');
});
