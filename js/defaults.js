// Startdaten für einen neuen Tresor

const EXPENSE = [
  ['Wohnen & Nebenkosten', '🏠'],
  ['Lebensmittel', '🛒'],
  ['Restaurant & Café', '🍽️'],
  ['Mobilität', '🚗'],
  ['Versicherungen', '🛡️'],
  ['Abos & Verträge', '📺'],
  ['Telefon & Internet', '📱'],
  ['Gesundheit & Drogerie', '💊'],
  ['Freizeit & Hobby', '🎟️'],
  ['Shopping & Kleidung', '🛍️'],
  ['Bildung', '📚'],
  ['Urlaub & Reisen', '✈️'],
  ['Geschenke & Spenden', '🎁'],
  ['Sparen & Investieren', '📈'],
  ['Gebühren & Steuern', '🧾'],
  ['Sonstige Ausgaben', '📦'],
];

const INCOME = [
  ['Gehalt', '💼'],
  ['Nebeneinkommen', '🧰'],
  ['Erstattungen', '↩️'],
  ['Zinsen & Dividenden', '💶'],
  ['Kindergeld & Zuschüsse', '👪'],
  ['Sonstige Einnahmen', '➕'],
];

const RULES = {
  'Lebensmittel': ['rewe', 'edeka', 'aldi', 'lidl', 'netto', 'penny', 'kaufland', 'norma', 'tegut', 'globus', 'denns', 'alnatura', 'real,-', 'marktkauf'],
  'Gesundheit & Drogerie': ['dm-drogerie', 'dm drogerie', 'rossmann', 'apotheke', 'docmorris', 'shop apotheke'],
  'Restaurant & Café': ['lieferando', 'mcdonald', 'burger king', 'starbucks', 'restaurant', 'wolt', 'kfc', 'subway', 'vapiano'],
  'Mobilität': ['deutsche bahn', 'db vertrieb', 'aral', 'shell', 'esso', 'jet ', 'totalenergies', 'avia', 'uber', 'bolt', 'tier ', 'flixbus', 'mvg', 'bvg', 'hvv', 'kvb', 'deutschlandticket', 'parken', 'tankstelle'],
  'Abos & Verträge': ['netflix', 'spotify', 'disney', 'amazon prime', 'dazn', 'sky deutschland', 'apple.com/bill', 'youtube premium', 'audible', 'icloud', 'google one', 'fitx', 'mcfit', 'urban sports'],
  'Telefon & Internet': ['telekom', 'vodafone', 'o2 ', 'telefonica', '1&1', 'congstar', 'freenet'],
  'Versicherungen': ['versicherung', 'allianz', 'huk', 'ergo', 'axa', 'generali', 'debeka', 'devk', 'r+v'],
  'Wohnen & Nebenkosten': ['miete', 'stadtwerke', 'strom', 'eon', 'e.on', 'vattenfall', 'enbw', 'rundfunk', 'ard zdf', 'hausgeld', 'nebenkosten'],
  'Shopping & Kleidung': ['amazon', 'zalando', 'h&m', 'ikea', 'otto', 'mediamarkt', 'saturn', 'about you', 'decathlon', 'primark', 'tk maxx'],
  'Gebühren & Steuern': ['finanzamt', 'kontoführung', 'entgelt', 'gebühr'],
  'Gehalt': ['gehalt', 'lohn', 'bezüge'],
  'Kindergeld & Zuschüsse': ['kindergeld', 'familienkasse', 'elterngeld'],
  'Zinsen & Dividenden': ['zinsen', 'dividende', 'ertrag'],
};

export function defaultData(uid, t) {
  const categories = [];
  for (const [name, icon] of EXPENSE) categories.push({ id: uid(), name, icon, type: 'expense', updatedAt: t });
  for (const [name, icon] of INCOME) categories.push({ id: uid(), name, icon, type: 'income', updatedAt: t });
  const byName = Object.fromEntries(categories.map((c) => [c.name, c.id]));
  const rules = [];
  for (const [cat, words] of Object.entries(RULES)) {
    for (const w of words) rules.push({ id: uid(), keyword: w, categoryId: byName[cat], updatedAt: t });
  }
  return {
    version: 1,
    categories,
    transactions: [],
    recurring: [],
    rules,
    documents: [],
    watchlist: [],
    settings: { finnhubKey: '', currency: 'EUR', updatedAt: t },
  };
}
