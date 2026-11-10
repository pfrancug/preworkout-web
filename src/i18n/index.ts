import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import { en } from './locales/en';
import { pl } from './locales/pl';

const resources = {
  en: { translation: en },
  pl: { translation: pl },
};

const SUPPORTED_LANGUAGES = ['en', 'pl'];

const detectLanguage = (): string => {
  const stored = localStorage.getItem('i18nextLng');
  if (stored && SUPPORTED_LANGUAGES.includes(stored)) {
    return stored;
  }

  const browserLang = navigator.language.split('-')[0];

  return SUPPORTED_LANGUAGES.includes(browserLang) ? browserLang : 'en';
};

i18n.use(initReactI18next).init({
  resources,
  lng: detectLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export { i18n };
