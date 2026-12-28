import { createContext, useContext, useMemo } from "react";
import { createT } from "./index.js";

const I18nContext = createContext({ locale: "ja", t: createT("ja") });

export function I18nProvider({ locale, children }) {
  const value = useMemo(() => ({ locale, t: createT(locale) }), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** 画面の中で `const { t } = useI18n();` として使う */
export function useI18n() {
  return useContext(I18nContext);
}
