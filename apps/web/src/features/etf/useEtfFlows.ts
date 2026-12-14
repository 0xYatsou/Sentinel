import { useEffect, useState } from 'react';
import { fetchEtfFlows, parseStoredEtfFlows, type EtfFlows } from '@sentinel/adapters';
import { ETF_ASSETS, type EtfAsset } from '@sentinel/core';

/** Un chiffre par jour : inutile d'interroger souvent. */
const REFRESH_MS = 30 * 60_000;
/** Réessai tant qu'un actif n'a aucun chiffre, puis pour un relevé incomplet ou ancien. */
const FIRST_RETRY_MS = 30_000;
const RETRY_MS = 60_000;
const KEY = 'sentinel.etf.v1';

type Books = Partial<Record<EtfAsset, EtfFlows>>;
export interface EtfState {
  books: Books;
  /** Actifs dont la dernière lecture a échoué. */
  failed: readonly EtfAsset[];
}

function load(): Books {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    const known = Array.isArray(raw) ? raw.flatMap((r) => parseStoredEtfFlows(r) ?? []) : [];
    return Object.fromEntries(known.map((b) => [b.asset, b]));
  } catch {
    return {};
  }
}

function save(books: Books) {
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.values(books)));
  } catch {
    // Stockage indisponible : le relevé vaut pour la session.
  }
}

/** Le détail par fonds couvre la dernière séance publiée. */
const hasFunds = ({ days, funds }: EtfFlows) => funds.some((f) => f.date === days.at(-1)?.date);

/** Flux des ETF, l'un après l'autre. Le dernier relevé survit aux pannes et au rechargement. */
export function useEtfFlows(): EtfState {
  const [state, setState] = useState<EtfState>(() => ({ books: load(), failed: [] }));
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let books = load();
    const run = async () => {
      const failed: EtfAsset[] = [];
      if (!document.hidden) {
        for (const asset of ETF_ASSETS) {
          const known = books[asset];
          if (known && hasFunds(known) && Date.now() - known.at < REFRESH_MS) continue;
          try {
            const fresh = await fetchEtfFlows(asset, { signal });
            // Détail par fonds muet : celui du relevé précédent reste valable pour sa séance.
            const funds = fresh.funds.length > 0 ? fresh.funds : (known?.funds ?? []);
            books = { ...books, [asset]: { ...fresh, funds } };
            save(books);
          } catch {
            failed.push(asset);
          }
          if (signal.aborted) return;
          setState({ books, failed: [...failed] });
        }
      }
      const waiting = ETF_ASSETS.some((a) => !books[a]);
      timer = setTimeout(() => void run(), waiting ? FIRST_RETRY_MS : RETRY_MS);
    };
    timer = setTimeout(() => void run(), 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);
  return state;
}
