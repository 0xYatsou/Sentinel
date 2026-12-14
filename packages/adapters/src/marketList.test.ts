import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMarkets, fetchQuotes, resetContracts } from './marketList.ts';

// Lignes réduites à partir de réponses réelles du 14/12/2026.
const bn = (symbol: string, over = {}) => ({
  symbol,
  status: 'TRADING',
  contractType: 'PERPETUAL',
  quoteAsset: 'USDT',
  underlyingType: 'COIN',
  ...over,
});
const bnT = (symbol: string) => ({
  symbol,
  lastPrice: '110',
  openPrice: '100',
  quoteVolume: '5000',
});
const by = (symbol: string, over = {}) => ({
  symbol,
  status: 'Trading',
  contractType: 'LinearPerpetual',
  quoteCoin: 'USDT',
  symbolType: '',
  leverageFilter: { maxLeverage: '50.00' },
  ...over,
});
const byT = (symbol: string, over = {}) => ({
  symbol,
  lastPrice: '110',
  price24hPcnt: '0.1',
  turnover24h: '5000',
  fundingRate: '0.0001',
  fundingIntervalHour: '4',
  openInterestValue: '2000',
  singleOpenInterestValue: '1000',
  ...over,
});
const okxC = (coin: string, over = {}) => ({
  instId: `${coin}-USDT-SWAP`,
  state: 'live',
  settleCcy: 'USDT',
  ctType: 'linear',
  instCategory: '1',
  lever: '100',
  ...over,
});
const okxT = (instId: string) => ({ instId, last: '110', open24h: '100', volCcy24h: '50' });
const bg = (symbol: string, isRwa: string) => ({
  symbol,
  symbolType: 'perpetual',
  symbolStatus: 'normal',
  quoteCoin: 'USDT',
  isRwa,
  maxLever: '150',
  fundInterval: '8',
});
const bgT = (symbol: string) => ({
  symbol,
  lastPr: '110',
  change24h: '0.1',
  quoteVolume: '5000',
  fundingRate: '0.0001',
  holdingAmount: '10',
});

const ROUTES: readonly [string, unknown][] = [
  [
    'fapi/v1/exchangeInfo',
    {
      symbols: [
        bn('BTCUSDT'),
        bn('NVDAUSDT', { contractType: 'TRADIFI_PERPETUAL', underlyingType: 'EQUITY' }),
        bn('OLDUSDT', { status: 'SETTLING' }),
        bn('BTCUSDC', { quoteAsset: 'USDC' }),
        bn('牛来USDT'),
      ],
    },
  ],
  ['fapi/v1/fundingInfo', [{ symbol: 'NVDAUSDT', fundingIntervalHours: 4 }]],
  ['fapi/v1/ticker/24hr?symbol=', bnT('BTCUSDT')],
  ['fapi/v1/ticker/24hr', ['BTCUSDT', 'NVDAUSDT', 'OLDUSDT', 'BTCUSDC', '牛来USDT'].map(bnT)],
  [
    'fapi/v1/premiumIndex',
    ['BTCUSDT', 'NVDAUSDT'].map((symbol) => ({ symbol, lastFundingRate: '0.0001' })),
  ],
  ['api/v3/ticker/24hr', [bnT('BTCUSDT'), bnT('ETHBTC'), { ...bnT('DEADUSDT'), quoteVolume: '0' }]],
  [
    'market/instruments-info',
    {
      retCode: 0,
      result: { list: [by('BTCUSDT'), by('EURUSDUSDT', { symbolType: 'forex' })] },
    },
  ],
  [
    'market/tickers?category=linear',
    {
      retCode: 0,
      result: {
        // Contrat à terme : funding vide, absent des perpétuels.
        list: [byT('BTCUSDT'), byT('EURUSDUSDT'), byT('BTCUSDT-25DEC26', { fundingRate: '' })],
      },
    },
  ],
  [
    'public/instruments',
    {
      code: '0',
      data: [okxC('BTC'), okxC('XAU', { instCategory: '4' }), okxC('OLD', { state: 'suspend' })],
    },
  ],
  [
    'market/tickers?instType=SWAP',
    { code: '0', data: ['BTC', 'XAU', 'OLD'].map((c) => okxT(`${c}-USDT-SWAP`)) },
  ],
  ['market/tickers?instType=SPOT', { code: '0', data: [okxT('BTC-USDT'), okxT('BTC-EUR')] }],
  ['public/open-interest', { code: '0', data: [{ instId: 'BTC-USDT-SWAP', oiCcy: '10' }] }],
  [
    'public/funding-rate',
    {
      code: '0',
      data: [
        {
          instId: 'BTC-USDT-SWAP',
          fundingRate: '0.0001',
          fundingTime: '1797264000000',
          prevFundingTime: '1797249600000',
        },
      ],
    },
  ],
  [
    'spot/public/symbols',
    {
      code: '00000',
      data: [
        { symbol: 'BTCUSDT', baseCoin: 'BTC' },
        { symbol: 'RNVDAUSDT', baseCoin: 'rNVDA' },
      ],
    },
  ],
  ['spot/market/tickers', { code: '00000', data: [bgT('BTCUSDT'), bgT('RNVDAUSDT')] }],
  ['mix/market/contracts', { code: '00000', data: [bg('BTCUSDT', 'NO'), bg('NVDAUSDT', 'YES')] }],
  ['mix/market/tickers', { code: '00000', data: [bgT('BTCUSDT'), bgT('NVDAUSDT')] }],
];
const api = (routes = ROUTES) =>
  vi.fn<typeof fetch>(async (url) => {
    const hit = routes.find(([part]) => String(url).includes(part));
    return hit ? Response.json(hit[1]) : new Response('', { status: 500 });
  });
const list = async (...args: Parameters<typeof fetchMarkets>) =>
  (await fetchMarkets(args[0], args[1], { fetchImpl: api(), ...args[2] })).markets;

describe('marchés de chaque plateforme', () => {
  beforeEach(resetContracts);

  it('Binance : contrats USDT ouverts, funding ramené à 8 h', async () => {
    const rows = await list('binance', 'perp');
    expect(rows.map((r) => [r.coin, r.category])).toEqual([
      ['BTC', 'crypto'],
      ['NVDA', 'stocks'],
    ]);
    const [btc, nvda] = rows;
    expect(btc?.change24h).toBeCloseTo(0.1);
    expect(btc?.delta24h).toBeCloseTo(10);
    expect(btc?.funding8h).toBeCloseTo(0.0001);
    expect(nvda?.funding8h).toBeCloseTo(0.0002);
    // Ni levier ni Open Interest groupé : absents, jamais zéro.
    expect([btc?.maxLeverage, btc?.openInterest]).toEqual([null, null]);
  });

  it('Bybit : Open Interest compté d’un seul côté, contrats à terme écartés', async () => {
    const rows = await list('bybit', 'perp');
    expect(rows.map((r) => [r.coin, r.category])).toEqual([
      ['BTC', 'crypto'],
      ['EURUSD', 'other'],
    ]);
    expect(rows[0]).toMatchObject({ openInterest: 1000, maxLeverage: 50, volume24h: 5000 });
    expect(rows[0]?.funding8h).toBeCloseTo(0.0002);
  });

  it('OKX : volume et Open Interest convertis au dernier prix', async () => {
    const rows = await list('okx', 'perp');
    expect(rows.map((r) => [r.coin, r.category])).toEqual([
      ['BTC', 'crypto'],
      ['XAU', 'commodities'],
    ]);
    expect(rows[0]).toMatchObject({ volume24h: 5500, openInterest: 1100 });
    expect(rows[0]?.funding8h).toBeCloseTo(0.0002);
    expect(rows[1]).toMatchObject({ funding8h: null, openInterest: null });
  });

  it('Bitget : actifs réels non distingués, donc « autres »', async () => {
    const rows = await list('bitget', 'perp');
    expect(rows.map((r) => [r.coin, r.category])).toEqual([
      ['BTC', 'crypto'],
      ['NVDA', 'other'],
    ]);
  });

  it('spot : paires USDT échangées depuis 24 h', async () => {
    expect((await list('binance', 'spot')).map((r) => r.coin)).toEqual(['BTC']);
    const okx = await list('okx', 'spot');
    expect(okx).toMatchObject([{ coin: 'BTC', volume24h: 50, funding8h: null }]);
  });

  it('Bitget spot : sépare les actions tokenisées des cryptos', async () => {
    const rows = await list('bitget', 'spot');
    expect(rows.map((r) => [r.coin, r.category])).toEqual([
      ['BTC', 'crypto'],
      ['RNVDA', 'stocks'],
    ]);
  });

  it('ne relit pas les contrats à chaque relevé', async () => {
    const fetchImpl = api();
    await fetchMarkets('bybit', 'perp', { fetchImpl });
    await fetchMarkets('bybit', 'perp', { fetchImpl });
    const calls = fetchImpl.mock.calls.filter(([u]) => String(u).includes('instruments-info'));
    expect(calls).toHaveLength(1);
  });

  it('signale une réponse illisible ou refusée', async () => {
    const refused = api([['market', { retCode: 10001, result: {} }]]);
    await expect(fetchMarkets('bybit', 'perp', { fetchImpl: refused })).rejects.toThrow('refusé');
    const empty = api([['ticker', []]]);
    await expect(fetchMarkets('binance', 'spot', { fetchImpl: empty })).rejects.toThrow('invalide');
  });

  it('cote les favoris, sans inventer celui qui manque', async () => {
    const one = await fetchQuotes('binance', 'perp', ['BTC'], { fetchImpl: api() });
    expect(one.get('BTC')?.price).toBe(110);
    expect(one.get('BTC')?.change24h).toBeCloseTo(0.1);
    const none = await fetchQuotes('okx', 'perp', ['BTC'], { fetchImpl: api([]) });
    expect(none.size).toBe(0);
  });
});
