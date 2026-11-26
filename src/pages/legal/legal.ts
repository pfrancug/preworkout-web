import { useState } from 'react';

export type LegalLang = 'pl' | 'en';

export const LEGAL_CONTACT_EMAIL = 'piotr.francug@icloud.com';

const initialLang = (): LegalLang => {
  if (typeof navigator === 'undefined') {
    return 'pl';
  }

  return navigator.language.toLowerCase().startsWith('pl') ? 'pl' : 'en';
};

export const useLegalLang = (): [LegalLang, (lang: LegalLang) => void] => {
  const [lang, setLang] = useState<LegalLang>(initialLang);

  return [lang, setLang];
};
