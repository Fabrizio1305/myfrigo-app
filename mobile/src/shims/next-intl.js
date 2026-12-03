// Les composants de l'app web importent `useTranslations` depuis next-intl.
// Dans l'app embarquée (sans Next), le même hook vient de use-intl — le cœur de
// next-intl, même API, mêmes dictionnaires messages/*.json.
export { useTranslations, useLocale, useFormatter, IntlProvider as NextIntlClientProvider } from "use-intl";
