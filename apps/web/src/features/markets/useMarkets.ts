import {
  dailyMarketsSchema,
  liveMarketsSchema,
  type DailyMarkets,
  type LiveMarkets,
} from '@sentinel/adapters/markets';
import { usePolled } from '../../ui/usePolled.ts';

const LIVE_MS = 60_000;
const DAILY_MS = 60 * 60_000;

const parseLive = (raw: unknown): LiveMarkets => liveMarketsSchema.parse(raw);
const parseDaily = (raw: unknown): DailyMarkets => dailyMarketsSchema.parse(raw);

const always = () => true;
const allSeries = (d: DailyMarkets) => d.failed.length === 0;

export const useLiveMarkets = () => usePolled('/api/markets/live', parseLive, LIVE_MS, always);
export const useDailyMarkets = () =>
  usePolled('/api/markets/daily', parseDaily, DAILY_MS, allSeries);
