import { codeToName } from "./serviceNames";
import { getServiceNameHi } from "../i18n/serviceNames";

// Indian spellings and common misspellings, applied to both the query and the service names.
const CANONICAL = {
  licence: "license", licences: "license", licenses: "license", lisence: "license", lisense: "license",
  aadhar: "aadhaar", adhar: "aadhaar", adhaar: "aadhaar", aadhhar: "aadhaar",
  rashan: "ration",
  certificates: "certificate",
};

// Abbreviations people type, expanded to the words in service names. Applied to the query only.
const ABBREVIATIONS = {
  dl: ["driving", "license"],
  itr: ["income", "tax", "return"],
  epic: ["voter"],
  pf: ["epf"],
};

const STOP_WORDS = new Set([
  "a", "an", "the", "of", "for", "to", "in", "my", "how", "apply", "online", "get",
  "के", "का", "की", "लिए", "में", "और",
]);

const WEIGHTS = { name: 10, hindi: 10, code: 6, category: 3 };

function words(text) {
  return (text || "")
    .toLowerCase()
    .replace(/[_\-–()/,.:&]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map(w => CANONICAL[w] || w);
}

function queryTokens(query) {
  const all = words(query);
  const meaningful = all.filter(w => !STOP_WORDS.has(w));
  return (meaningful.length ? meaningful : all).flatMap(w => ABBREVIATIONS[w] || [w]);
}

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

function isTypoOf(token, word) {
  if (token.length < 4) return false;
  const max = token.length >= 8 ? 2 : 1;
  if (editDistance(token, word) <= max) return true;
  // Still typing: compare against the start of the longer word.
  return word.length > token.length && editDistance(token, word.slice(0, token.length)) <= max;
}

const MATCHERS = {
  strict: (token, list) => (list.includes(token) ? 1 : list.some(w => w.startsWith(token)) ? 0.8 : 0),
  substring: (token, list) => (token.length >= 3 && list.some(w => w.includes(token)) ? 0.3 : 0),
  typo: (token, list) => (list.some(w => isTypoOf(token, w)) ? 0.5 : 0),
};

function tokenScore(token, fields, matcher) {
  let best = 0;
  for (const [field, weight] of Object.entries(WEIGHTS)) {
    best = Math.max(best, weight * matcher(token, fields[field]));
  }
  return best;
}

// Ranks services for a search box. Whole-word and word-start matches come first; part-of-a-word
// matches and typo matches are used for a word only when nothing matches it more closely.
// Hindi names are always searched, whatever the page language. Ties keep the input order.
export function searchServices(services, query) {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return services;

  const entries = services.map(s => {
    const name = s.name || codeToName(s.serviceCode);
    return {
      service: s,
      phrase: words(name).join(" "),
      fields: {
        name: words(name),
        hindi: words(getServiceNameHi(s.serviceCode)),
        code: words(s.serviceCode),
        category: words(s.category),
      },
      scores: [],
    };
  });

  for (const token of tokens) {
    let scores = [];
    for (const kind of ["strict", "substring", "typo"]) {
      scores = entries.map(e => tokenScore(token, e.fields, MATCHERS[kind]));
      if (scores.some(s => s > 0)) break;
    }
    entries.forEach((e, i) => e.scores.push(scores[i]));
  }

  const queryPhrase = tokens.join(" ");
  return entries
    .map(e => {
      let total = e.scores.reduce((sum, s) => sum + s, 0);
      if (total > 0 && tokens.length > 1 && e.scores.every(s => s > 0)) total += 15;
      if (e.phrase === queryPhrase) total += 30;
      else if (e.phrase.startsWith(queryPhrase)) total += 10;
      return { service: e.service, total };
    })
    .filter(r => r.total > 0)
    .sort((a, b) => b.total - a.total)
    .map(r => r.service);
}
