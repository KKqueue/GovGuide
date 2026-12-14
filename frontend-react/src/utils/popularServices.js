import { codeToName } from "./serviceNames";

// The services most people come for, in the order the catalogue and the product page list them first.
export const POPULAR_SERVICES = [
  "AADHAAR_NEW_ENROLLMENT", "PAN_INSTANT_EPAN", "PASSPORT_FRESH_ORDINARY",
  "VOTER_ID_NEW_REGISTRATION", "DRIVING_LICENSE_FRESH", "RATION_CARD_NEW_APPLICATION",
  "BIRTH_CERTIFICATE_REGISTRATION", "INCOME_TAX_RETURN_FILING", "GST_REGISTRATION",
  "MARRIAGE_CERTIFICATE_REGISTRATION", "CASTE_CERTIFICATE", "INCOME_CERTIFICATE",
  "DOMICILE_CERTIFICATE", "AADHAAR_UPDATE", "DIGILOCKER_ACCOUNT",
  "E_SHRAM_CARD", "PM_KISAN_REGISTRATION", "AYUSHMAN_BHARAT_PMJAY",
  "MSME_UDYAM_REGISTRATION", "DRIVING_LICENSE_RENEWAL",
];

export function sortByPopular(services) {
  return [...services].sort((a, b) => {
    const ai = POPULAR_SERVICES.indexOf(a.serviceCode);
    const bi = POPULAR_SERVICES.indexOf(b.serviceCode);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return (a.name || codeToName(a.serviceCode)).localeCompare(b.name || codeToName(b.serviceCode));
  });
}
