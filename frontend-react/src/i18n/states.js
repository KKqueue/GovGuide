// India's 28 states and 8 union territories, by their ISO 3166-2:IN codes, in English alphabetical order.
export const INDIAN_STATES = [
  { code: "AN", en: "Andaman and Nicobar Islands", hi: "अंडमान और निकोबार द्वीपसमूह" },
  { code: "AP", en: "Andhra Pradesh", hi: "आंध्र प्रदेश" },
  { code: "AR", en: "Arunachal Pradesh", hi: "अरुणाचल प्रदेश" },
  { code: "AS", en: "Assam", hi: "असम" },
  { code: "BR", en: "Bihar", hi: "बिहार" },
  { code: "CH", en: "Chandigarh", hi: "चंडीगढ़" },
  { code: "CG", en: "Chhattisgarh", hi: "छत्तीसगढ़" },
  { code: "DH", en: "Dadra and Nagar Haveli and Daman and Diu", hi: "दादरा और नगर हवेली और दमन और दीव" },
  { code: "DL", en: "Delhi", hi: "दिल्ली" },
  { code: "GA", en: "Goa", hi: "गोवा" },
  { code: "GJ", en: "Gujarat", hi: "गुजरात" },
  { code: "HR", en: "Haryana", hi: "हरियाणा" },
  { code: "HP", en: "Himachal Pradesh", hi: "हिमाचल प्रदेश" },
  { code: "JK", en: "Jammu and Kashmir", hi: "जम्मू और कश्मीर" },
  { code: "JH", en: "Jharkhand", hi: "झारखंड" },
  { code: "KA", en: "Karnataka", hi: "कर्नाटक" },
  { code: "KL", en: "Kerala", hi: "केरल" },
  { code: "LA", en: "Ladakh", hi: "लद्दाख" },
  { code: "LD", en: "Lakshadweep", hi: "लक्षद्वीप" },
  { code: "MP", en: "Madhya Pradesh", hi: "मध्य प्रदेश" },
  { code: "MH", en: "Maharashtra", hi: "महाराष्ट्र" },
  { code: "MN", en: "Manipur", hi: "मणिपुर" },
  { code: "ML", en: "Meghalaya", hi: "मेघालय" },
  { code: "MZ", en: "Mizoram", hi: "मिज़ोरम" },
  { code: "NL", en: "Nagaland", hi: "नागालैंड" },
  { code: "OD", en: "Odisha", hi: "ओडिशा" },
  { code: "PY", en: "Puducherry", hi: "पुडुचेरी" },
  { code: "PB", en: "Punjab", hi: "पंजाब" },
  { code: "RJ", en: "Rajasthan", hi: "राजस्थान" },
  { code: "SK", en: "Sikkim", hi: "सिक्किम" },
  { code: "TN", en: "Tamil Nadu", hi: "तमिलनाडु" },
  { code: "TS", en: "Telangana", hi: "तेलंगाना" },
  { code: "TR", en: "Tripura", hi: "त्रिपुरा" },
  { code: "UP", en: "Uttar Pradesh", hi: "उत्तर प्रदेश" },
  { code: "UK", en: "Uttarakhand", hi: "उत्तराखंड" },
  { code: "WB", en: "West Bengal", hi: "पश्चिम बंगाल" },
];

export function stateName(code, lang) {
  const state = INDIAN_STATES.find((s) => s.code === code);
  return state ? (lang === "hi" ? state.hi : state.en) : code;
}

const KEY = "govguide-state";

// The person's state, kept on this device. Saving their "About you" details sets it too.
export function savedState() {
  try {
    const code = localStorage.getItem(KEY);
    return INDIAN_STATES.some((s) => s.code === code) ? code : "";
  } catch {
    return "";
  }
}

export function saveState(code) {
  try {
    if (code) localStorage.setItem(KEY, code);
    else localStorage.removeItem(KEY);
  } catch {}
}
