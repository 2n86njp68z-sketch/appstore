import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { getLang, setLangGlobal, type Lang } from '@/lib/i18n';

const KEY = 'portfoy/lang/v1';

interface LangValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** Kayıtlı dil okundu mu (okunana kadar uygulama çizilmez). */
  loaded: boolean;
}

const LangContext = createContext<LangValue>({ lang: 'tr', setLang: () => {}, loaded: true });

/** Seçili dil: telefonda saklanır; değişince modül düzeyindeki dil de güncellenir. */
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setState] = useState<Lang>(getLang());
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v === 'en' || v === 'tr') {
          setLangGlobal(v);
          setState(v);
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);
  const setLang = useCallback((l: Lang) => {
    setLangGlobal(l);
    setState(l);
    AsyncStorage.setItem(KEY, l).catch(() => {});
  }, []);
  return <LangContext.Provider value={{ lang, setLang, loaded }}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);
