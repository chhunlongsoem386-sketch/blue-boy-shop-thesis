// Verified VET delivery locations should be added here from approved project references.
// Do not include company phone numbers in this customer-facing data source.
export const vetLocationsByProvince = {};

export const getVetDeliveryLocations = (provinceValue) =>
  (vetLocationsByProvince[provinceValue] || []).map((location) => ({
    ...location,
    labels: {
      EN: location.en || location.value,
      KH: location.kh || location.en || location.value,
      CN: location.cn || location.en || location.value,
    },
  }));
