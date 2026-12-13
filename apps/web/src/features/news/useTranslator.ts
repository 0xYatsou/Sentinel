import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Traduction par le modèle intégré au navigateur (API Translator de Chrome sur ordinateur) :
 * gratuite, et les textes ne quittent pas l'appareil. Absente ailleurs : titres originaux.
 */
interface BrowserTranslator {
  translate: (text: string) => Promise<string>;
  destroy: () => void;
}
interface TranslatorApi {
  create: (options: {
    sourceLanguage: string;
    targetLanguage: string;
  }) => Promise<BrowserTranslator>;
}

function translatorApi(): TranslatorApi | null {
  const api: unknown = Reflect.get(globalThis, 'Translator');
  return typeof api === 'function' && 'create' in api ? (api as unknown as TranslatorApi) : null;
}

export type TranslationStatus = 'unsupported' | 'off' | 'preparing' | 'on' | 'error';

export function useTranslator(texts: readonly string[]) {
  const [status, setStatus] = useState<TranslationStatus>(() =>
    translatorApi() ? 'off' : 'unsupported',
  );
  const [done, setDone] = useState<ReadonlyMap<string, string>>(new Map());
  const translator = useRef<BrowserTranslator | null>(null);
  /** Textes déjà confiés au modèle, pour ne pas les redemander. */
  const asked = useRef(new Set<string>());

  // Le premier usage peut télécharger le modèle : seulement après un clic.
  const toggle = useCallback(async () => {
    if (status === 'on') {
      setStatus('off');
      return;
    }
    const api = translatorApi();
    if (!api) return;
    setStatus('preparing');
    try {
      translator.current ??= await api.create({ sourceLanguage: 'en', targetLanguage: 'fr' });
      setStatus('on');
    } catch {
      setStatus('error');
    }
  }, [status]);

  useEffect(() => {
    const t = translator.current;
    if (status !== 'on' || !t) return;
    for (const text of texts) {
      if (asked.current.has(text)) continue;
      asked.current.add(text);
      t.translate(text).then(
        (fr) => setDone((prev) => new Map(prev).set(text, fr)),
        () => {
          // Titre non traduit : l'original reste affiché.
        },
      );
    }
  }, [status, texts]);

  useEffect(
    () => () => {
      translator.current?.destroy();
      translator.current = null;
    },
    [],
  );

  const translated = useCallback(
    (text: string) => (status === 'on' ? (done.get(text) ?? null) : null),
    [status, done],
  );
  return { status, toggle, translated };
}
