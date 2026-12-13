'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type Lang = 'en' | 'bn';
/** Who is reading: the patient, or someone beside them (family, friend, attendant). */
export type Who = 'patient' | 'companion';

interface Prefs { lang: Lang; who: Who; setLang: (l: Lang) => void; setWho: (w: Who) => void }
const Ctx = createContext<Prefs>({ lang: 'en', who: 'patient', setLang: () => {}, setWho: () => {} });

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} };

export function PrefsProvider({ children }: { children: React.ReactNode }) {
  const [lang, setL] = useState<Lang>('en');
  const [who, setW] = useState<Who>('patient');
  useEffect(() => {
    if (read('rc-lang') === 'bn') setL('bn');
    if (read('rc-who') === 'companion') setW('companion');
  }, []);
  const setLang = useCallback((l: Lang) => { setL(l); write('rc-lang', l); }, []);
  const setWho = useCallback((w: Who) => { setW(w); write('rc-who', w); }, []);
  return <Ctx.Provider value={{ lang, who, setLang, setWho }}>{children}</Ctx.Provider>;
}
export const usePrefs = () => useContext(Ctx);

export function LangSwitch() {
  const { lang, setLang } = usePrefs();
  return (
    <div className="inline-flex shrink-0 rounded-full border border-line bg-white p-0.5 text-xs" role="group" aria-label="Language">
      {(['en', 'bn'] as const).map((l) => (
        <button key={l} type="button" lang={l} onClick={() => setLang(l)} aria-pressed={lang === l} aria-label={l === 'en' ? 'English' : 'বাংলা'} className={`min-h-8 rounded-full px-2.5 ${lang === l ? 'bg-teal font-medium text-white' : 'text-muted hover:text-navy'}`}>{l === 'en' ? 'EN' : 'বাং'}</button>
      ))}
    </div>
  );
}
