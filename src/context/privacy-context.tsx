import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { isMasked, setMaskedGlobal } from '@/lib/privacy';

const KEY = 'portfoy/masked/v1';

interface PrivacyValue {
  masked: boolean;
  toggleMasked: () => void;
  /** Kayıtlı seçim okundu mu (okunana kadar uygulama çizilmez). */
  loaded: boolean;
}

const PrivacyContext = createContext<PrivacyValue>({ masked: false, toggleMasked: () => {}, loaded: true });

/** Portföyü gizleme (sansür) seçimi: telefonda saklanır. */
export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [masked, setState] = useState(isMasked());
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v === '1') {
          setMaskedGlobal(true);
          setState(true);
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);
  const toggleMasked = useCallback(() => {
    setState((prev) => {
      const next = !prev;
      setMaskedGlobal(next);
      AsyncStorage.setItem(KEY, next ? '1' : '0').catch(() => {});
      return next;
    });
  }, []);
  return <PrivacyContext.Provider value={{ masked, toggleMasked, loaded }}>{children}</PrivacyContext.Provider>;
}

export const usePrivacy = () => useContext(PrivacyContext);
