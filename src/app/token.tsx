import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, LayoutAnimation, Linking, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Body, Button, Card, Chip, KeyValue, Label, Screen, TokenAvatar } from '../components/ui';
import { GlassOrb, GlassPill, LiquidCard } from '../components/glass';
import { ChartMode, PriceChart } from '../components/PriceChart';
import { LivePrice } from '../components/LivePrice';
import { useLiveTrades } from '../state/useLiveTrades';
import { applyTick, bucketSeconds, mergeTrades } from '../lib/live';
import { colors } from '../components/theme';
import { useWallet } from '../state/WalletContext';
import { useBalances } from '../state/useBalances';
import { usePrices } from '../state/usePrices';
import { formatAmount } from '../lib/amount';
import { formatChange, formatUsd, usdValue } from '../lib/prices';
import {
  CHART_RANGES,
  ChartPoint,
  ChartRange,
  DEX_WINDOWS,
  DexPair,
  fetchChart,
  fetchDexPair,
  fetchTrades,
  formatAgo,
  Trade,
  fetchTokenStats,
  formatAge,
  formatCompact,
  formatCompactUsd,
  formatPrice,
  RANGE_QUERY,
  rangeChange,
  TokenStats,
} from '../lib/market';
import { explorerAddressUrl, explorerTxUrl } from '../lib/networks';
import { isFeatured, knownToken, NATIVE_SOL, shortAddress } from '../lib/tokens';
import type { TokenRow } from '../state/useBalances';

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const PERIODS = ['5m', '1h', '6h', '24h'] as const;
const DEX_LABEL = { m5: '5m', h1: '1h', h6: '6h', h24: '24h' } as const;
const RANGE_LABEL: Record<ChartRange, string> = { '1H': 'past hour', '4H': 'past 4 hours', '1D': 'past day', '1W': 'past week', '1M': 'past month', '1Y': 'past year' };

function timeLabel(t: number, range: ChartRange) {
  const d = new Date(t * 1000);
  if (range === '1H' || range === '4H' || range === '1D') return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (range === '1W') return d.toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: range === '1Y' ? 'numeric' : undefined });
}

function Check({ ok, label, detail }: { ok: boolean | null; label: string; detail?: string }) {
  const icon = ok == null ? 'help-circle-outline' : ok ? 'checkmark-circle' : 'alert-circle';
  const color = ok == null ? colors.muted : ok ? colors.accent : colors.warn;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={{ color: colors.text, flex: 1 }}>{label}</Text>
      {detail ? <Text style={{ color: colors.muted, fontSize: 13 }}>{detail}</Text> : null}
    </View>
  );
}

export default function TokenDetail() {
  const { mint = NATIVE_SOL } = useLocalSearchParams<{ mint?: string }>();
  const navigation = useNavigation();
  const { network, settings, updateSettings, publicKey, jupiterKey, connection } = useWallet();
  const { rows } = useBalances();
  const [stats, setStats] = useState<TokenStats | null>(null);
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [range, setRange] = useState<ChartRange>('1D');
  const [points, setPoints] = useState<ChartPoint[]>([]);
  const [chartLoading, setChartLoading] = useState(false);
  const [scrub, setScrub] = useState<ChartPoint | null>(null);
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>('24h');
  const [copied, setCopied] = useState(false);
  const [dex, setDex] = useState<DexPair | null>(null);
  const [trades, setTrades] = useState<Trade[] | null>(null);
  const [now, setNow] = useState(Date.now());
  const pool = useRef<string | null>(null);
  // The freshest price we know: from a trade seen on-chain a moment ago, or DexScreener.
  const [tick, setTick] = useState<{ price: number; at: number; fromTrade: boolean } | null>(null);
  const [poolAddr, setPoolAddr] = useState<string | null>(null);
  const arrived = useRef(new Map<string, number>()); // when each streamed trade reached the phone
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const mode: ChartMode = settings.chartMode ?? 'line';
  const hidden = settings.hideBalances;
  const live = network.isMainnet;

  // A token you don't hold yet (opened from Market or Trending) still gets a page, so you can buy it.
  const known = knownToken(settings.network, mint);
  const row: TokenRow | undefined =
    (rows ?? []).find((r) => r.mint === mint) ??
    (known ? { ...known, amount: 0n } : undefined) ??
    (stats?.decimals != null ? { mint, symbol: stats.symbol ?? shortAddress(mint), name: stats.name ?? 'Token', decimals: stats.decimals, icon: stats.icon, amount: 0n } : undefined);
  const prices = usePrices(row ? [row.mint] : []);
  const price = row ? prices.get(row.mint) : undefined;
  const watched = (settings.watchlist ?? []).includes(mint);

  // Live numbers: refresh the stats every 15 seconds and the chart every minute while this page is open.
  const loadStats = useCallback(
    async (force = false) => {
      if (!live) return;
      const s = await fetchTokenStats(mint, jupiterKey, force);
      setStats(s);
      setStatsLoaded(true);
    },
    [mint, jupiterKey, live],
  );
  // DexScreener pair: price, liquidity, volume and buy/sell counts, every 10 seconds.
  // Its pool is also used for the chart and the trade list, so all three show the same market.
  const loadDex = useCallback(
    async (force = false) => {
      if (!live) return;
      const d = await fetchDexPair(mint, force);
      if (d) {
        pool.current = d.pairAddress;
        setPoolAddr(d.pairAddress);
        // A trade seen on-chain is fresher than DexScreener, so it wins for a few seconds.
        if (d.priceUsd != null) setTick((t) => (t?.fromTrade && Date.now() - t.at < 5000 ? t : { price: d.priceUsd!, at: Date.now(), fromTrade: false }));
      }
      setDex(d);
    },
    [mint, live],
  );
  const loadTrades = useCallback(
    async (force = false) => {
      if (!live) return;
      const fetched = await fetchTrades(mint, force, pool.current);
      setTrades((cur) => mergeTrades(cur ?? [], fetched));
      setNow(Date.now());
    },
    [mint, live],
  );
  const loadChart = useCallback(
    async (force = false) => {
      if (!live) return;
      setChartLoading(true);
      setPoints(await fetchChart(mint, range, force, pool.current));
      setChartLoading(false);
    },
    [mint, range, live],
  );
  useEffect(() => {
    // The pair comes first so the chart and trades use DexScreener's main pool when it has one.
    loadDex().finally(() => {
      loadChart();
      loadTrades();
    });
  }, [loadDex, loadChart, loadTrades]);
  useFocusEffect(
    useCallback(() => {
      loadStats();
      const a = setInterval(() => loadStats(true), 15_000);
      const b = setInterval(() => loadChart(true), 30_000);
      const c = setInterval(() => loadDex(true), 2_000);
      const d = setInterval(() => loadTrades(true), 15_000);
      const e = setInterval(() => setNow(Date.now()), 1_000);
      return () => {
        clearInterval(a);
        clearInterval(b);
        clearInterval(c);
        clearInterval(d);
        clearInterval(e);
      };
    }, [loadStats, loadChart, loadDex, loadTrades]),
  );

  React.useLayoutEffect(() => {
    const symbol = row?.symbol ?? stats?.symbol;
    navigation.setOptions({
      title: symbol ?? 'Token',
      headerRight: live
        ? () => (
            <Pressable
              hitSlop={12}
              style={{ marginRight: 14 }}
              accessibilityLabel={watched ? 'Remove from watchlist' : 'Add to watchlist'}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                const list = new Set(settings.watchlist ?? []);
                if (watched) list.delete(mint);
                else list.add(mint);
                updateSettings({ watchlist: [...list] });
              }}
            >
              <Ionicons name={watched ? 'star' : 'star-outline'} size={22} color={watched ? colors.warn : colors.text} />
            </Pressable>
          )
        : undefined,
    });
  }, [navigation, row?.symbol, stats?.symbol, watched, live, settings.watchlist, mint, updateSettings]);

  // Every buy and sell on the token's pool, the moment Solana confirms it.
  const quoteUsd = dex?.priceUsd != null && dex.priceInOther ? dex.priceUsd / dex.priceInOther : null;
  const { streaming } = useLiveTrades({
    connection,
    enabled: live && focused,
    mint,
    pool: poolAddr,
    quoteMint: dex?.otherMint,
    quoteUsd,
    marketPrice: dex?.priceUsd ?? stats?.price ?? null,
    onTrade: (t) => {
      arrived.current.set(t.tx, Date.now());
      LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
      setTrades((cur) => mergeTrades(cur ?? [], [t]));
      if (t.priceUsd != null) setTick({ price: t.priceUsd, at: Date.now(), fromTrade: true });
    },
  });
  // The chart moves every second with the latest price, filling the current candle as it goes.
  const tickRef = useRef(tick);
  tickRef.current = tick;
  const scrubbing = useRef(false);
  scrubbing.current = scrub != null;
  useEffect(() => {
    if (!live || !focused) return;
    const q = RANGE_QUERY[range];
    const bucket = bucketSeconds(q.timeframe, q.aggregate);
    const id = setInterval(() => {
      const t = tickRef.current;
      if (t && !scrubbing.current) setPoints((p) => applyTick(p, t.price, Math.floor(Date.now() / 1000), bucket));
    }, 1_000);
    return () => clearInterval(id);
  }, [live, focused, range]);

  const change = useMemo(() => rangeChange(points), [points]);

  if (!row && !stats && !dex) {
    return (
      <Screen>
        {live && !statsLoaded ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <Body muted>This token isn't in your wallet on {network.label}.</Body>
        )}
      </Screen>
    );
  }

  const isSol = mint === NATIVE_SOL;
  const symbol = row?.symbol ?? stats?.symbol ?? dex?.symbol ?? shortAddress(mint);
  const name = row?.name ?? stats?.name ?? 'Token';
  const icon = row?.icon ?? stats?.icon;
  const amount = row?.amount ?? 0n;
  const livePrice = tick?.price ?? dex?.priceUsd ?? stats?.price ?? price?.usd ?? null;
  const value = row ? usdValue(row.amount, row.decimals, livePrice != null ? { usd: livePrice, change24h: null } : undefined) : null;
  const shownPrice = scrub ? scrub.price : livePrice;
  const shownChange = scrub && points.length ? ((scrub.price - points[0].price) / points[0].price) * 100 : change ?? price?.change24h ?? null;
  const up = (shownChange ?? 0) >= 0;
  const lineColor = up ? colors.accent : colors.danger;
  const p = stats?.periods[period];

  const copyMint = async () => {
    await Clipboard.setStringAsync(mint);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const ensureListed = async () => {
    // Swap can only pick tokens it knows, so a token you found in Market is added to your list first.
    if (!row || (rows ?? []).some((r) => r.mint === mint) || known) return;
    const list = new Set(settings.customTokens[settings.network] ?? []);
    list.add(mint);
    await updateSettings({ customTokens: { ...settings.customTokens, [settings.network]: [...list] } });
  };
  const buy = async () => {
    await ensureListed();
    router.push({ pathname: '/swap', params: isSol ? { from: USDC, to: NATIVE_SOL, mode: 'buy' } : { from: NATIVE_SOL, to: mint, mode: 'buy' } });
  };
  const sell = () => router.push({ pathname: '/swap', params: isSol ? { from: NATIVE_SOL, to: USDC, mode: 'sell' } : { from: mint, to: NATIVE_SOL, mode: 'sell' } });
  const remove = () =>
    Alert.alert(`Remove ${symbol} from your list?`, 'This only hides it in the app. It does not touch any coins.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          const list = (settings.customTokens[settings.network] ?? []).filter((m) => m !== mint);
          await updateSettings({ customTokens: { ...settings.customTokens, [settings.network]: list } });
          router.back();
        },
      },
    ]);
  const open = (url?: string) => url && /^https:\/\//i.test(url) && Linking.openURL(url);
  const buys = p?.buys ?? 0;
  const sells = p?.sells ?? 0;

  return (
    <Screen>
      <LiquidCard>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {icon ? <Image source={{ uri: icon }} style={{ width: 48, height: 48, borderRadius: 24 }} /> : <TokenAvatar symbol={symbol} size={48} />}
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800' }} numberOfLines={1}>
                {name}
              </Text>
              {stats?.verified && <Ionicons name="checkmark-circle" size={16} color="#fff" />}
            </View>
            <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 13 }}>{symbol}</Text>
          </View>
          {live && (
            <GlassPill>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#3DFFB0' }} />
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Live</Text>
            </GlassPill>
          )}
        </View>

        {live && (
          <>
            <LivePrice value={shownPrice} format={formatPrice} style={{ color: '#fff', fontSize: 36, fontWeight: '800', marginTop: 14, letterSpacing: -0.5 }} />
            <Text style={{ color: up ? '#B8FFE6' : '#FFC2CB', fontWeight: '700', fontSize: 14 }}>
              {shownChange != null ? `${formatChange(shownChange)} ` : ''}
              <Text style={{ color: 'rgba(255,255,255,0.75)', fontWeight: '600' }}>{scrub ? timeLabel(scrub.t, range) : RANGE_LABEL[range]}</Text>
            </Text>
          </>
        )}

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <GlassPill>
            <Ionicons name="wallet-outline" size={14} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>
              {hidden ? '••••' : `${formatAmount(amount, row?.decimals ?? 0, 6)} ${symbol}`}
            </Text>
          </GlassPill>
          {value != null && (
            <GlassPill>
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{hidden ? '••••' : formatUsd(value)}</Text>
            </GlassPill>
          )}
        </View>

        <View style={{ flexDirection: 'row', marginTop: 18, alignSelf: 'stretch' }}>
          <GlassOrb icon="arrow-up" label="Send" disabled={amount === 0n} onPress={() => router.push({ pathname: '/send', params: { mint } })} />
          <GlassOrb icon="arrow-down" label="Receive" onPress={() => router.push('/receive')} />
          {network.canSwap && (
            <GlassOrb icon="swap-horizontal" label="Swap" onPress={() => router.push({ pathname: '/swap', params: amount > 0n ? { from: mint } : { to: mint } })} />
          )}
        </View>
      </LiquidCard>

      {live && (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '600' }}>
              {scrub?.open != null && mode === 'candles'
                ? `O ${formatPrice(scrub.open)}  H ${formatPrice(scrub.high)}  L ${formatPrice(scrub.low)}  C ${formatPrice(scrub.price)}`
                : streaming
                  ? 'Live from Solana, every second'
                  : 'Updates every second'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['line', 'candles'] as ChartMode[]).map((m) => (
                <Pressable
                  key={m}
                  accessibilityLabel={m === 'line' ? 'Line chart' : 'Candlestick chart'}
                  hitSlop={6}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    updateSettings({ chartMode: m });
                  }}
                  style={{
                    padding: 6,
                    borderRadius: 10,
                    backgroundColor: mode === m ? colors.cardAlt : 'transparent',
                  }}
                >
                  <Ionicons name={m === 'line' ? 'analytics-outline' : 'bar-chart-outline'} size={18} color={mode === m ? colors.text : colors.muted} />
                </Pressable>
              ))}
            </View>
          </View>
          <View style={{ marginHorizontal: -4 }}>
            {chartLoading && points.length === 0 ? (
              <View style={{ height: 200, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : points.length > 1 ? (
              <PriceChart points={points} color={lineColor} onScrub={setScrub} mode={mode} live />
            ) : (
              <View style={{ height: 120, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Ionicons name="analytics-outline" size={28} color={colors.muted} />
                <Body muted style={{ fontSize: 13, textAlign: 'center' }}>No price history yet. A chart shows once this token trades in a pool.</Body>
              </View>
            )}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {CHART_RANGES.map((r) => (
              <Chip key={r} label={r} selected={r === range} onPress={() => setRange(r)} />
            ))}
          </View>
        </Card>
      )}

      {network.canSwap && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title={`Buy ${symbol}`} icon="add-circle-outline" style={{ flex: 1 }} disabled={!row} onPress={buy} />
          <Button title={`Sell ${symbol}`} icon="remove-circle-outline" variant="secondary" style={{ flex: 1 }} disabled={amount === 0n} onPress={sell} />
        </View>
      )}
      {isFeatured(settings.network, mint) && (
        <Body muted style={{ fontSize: 13 }}>
          One of your own tokens. It always shows in your wallet on Mainnet. Buying and selling works once it has a market that Jupiter can trade.
        </Body>
      )}

      {live && dex && (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Label>
              {(dex.symbol ?? symbol) + '/' + (dex.otherSymbol ?? '?')} on {dex.dexId}
            </Label>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent }} />
              <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '700' }}>LIVE</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {DEX_WINDOWS.map((w) => {
              const c = dex.change[w];
              const tint = c == null ? colors.muted : c >= 0 ? colors.accent : colors.danger;
              return (
                <View key={w} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 12, backgroundColor: colors.cardAlt }}>
                  <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '700' }}>{DEX_LABEL[w]}</Text>
                  <Text style={{ color: tint, fontSize: 13, fontWeight: '800' }}>{c != null ? formatChange(c) : '–'}</Text>
                </View>
              );
            })}
          </View>
          <KeyValue k="Price" v={formatPrice(dex.priceUsd)} strong />
          {dex.priceInOther != null && (
            <KeyValue k={`Price in ${dex.otherSymbol ?? 'SOL'}`} v={`${dex.priceInOther.toPrecision(4)} ${dex.otherSymbol ?? ''}`} />
          )}
          <KeyValue k="24h volume" v={formatCompactUsd(dex.volume.h24)} />
          <KeyValue k="Market cap" v={formatCompactUsd(dex.marketCap)} />
          <KeyValue k="FDV" v={formatCompactUsd(dex.fdv)} />
          <KeyValue k="Liquidity" v={formatCompactUsd(dex.liquidityUsd)} strong />
          {dex.liquidityToken != null && <KeyValue k={`Pooled ${dex.symbol ?? symbol}`} v={formatCompact(dex.liquidityToken)} />}
          {dex.liquidityOther != null && <KeyValue k={`Pooled ${dex.otherSymbol ?? 'SOL'}`} v={formatCompact(dex.liquidityOther)} />}
          {dex.txns.h24 && (
            <>
              <KeyValue k="24h buys / sells" v={`${dex.txns.h24.buys.toLocaleString('en-US')} / ${dex.txns.h24.sells.toLocaleString('en-US')}`} />
              {dex.txns.h24.buys + dex.txns.h24.sells > 0 && (
                <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 2 }}>
                  <View style={{ flex: dex.txns.h24.buys, backgroundColor: colors.accent }} />
                  <View style={{ flex: dex.txns.h24.sells, backgroundColor: colors.danger }} />
                </View>
              )}
            </>
          )}
          {dex.createdAt != null && <KeyValue k="Pair created" v={`${formatAge(new Date(dex.createdAt).toISOString())} ago`.replace('today ago', 'today')} />}
          {dex.pairCount > 1 && <KeyValue k="Pools found" v={String(dex.pairCount)} />}
          {dex.url && <Button title="Open on DexScreener" icon="open-outline" variant="ghost" onPress={() => open(dex.url)} />}
        </Card>
      )}

      {live && trades && (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Label>Recent trades</Label>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: streaming ? colors.accent : colors.muted }} />
              <Text style={{ color: colors.muted, fontSize: 11 }}>{streaming ? 'Streaming live' : 'Updates every 15s'}</Text>
            </View>
          </View>
          {trades.length === 0 ? (
            <Body muted style={{ fontSize: 13 }}>No trades in the past day, or this token has no pool yet.</Body>
          ) : (
            trades.slice(0, 25).map((t) => {
              const buyT = t.kind === 'buy';
              const tint = buyT ? colors.accent : colors.danger;
              return (
                <Pressable
                  key={`${t.tx}:${t.kind}`}
                  onPress={() => Linking.openURL(explorerTxUrl(t.tx, network.id))}
                  style={({ pressed }) => [
                    { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, paddingHorizontal: 6, marginHorizontal: -6, borderRadius: 10 },
                    // A trade that just streamed in glows for a moment.
                    now - (arrived.current.get(t.tx) ?? 0) < 2500 && { backgroundColor: buyT ? 'rgba(25,211,162,0.12)' : 'rgba(255,90,110,0.12)' },
                    pressed && { opacity: 0.6 },
                  ]}
                >
                  <Ionicons name={buyT ? 'arrow-up-circle' : 'arrow-down-circle'} size={22} color={tint} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: tint, fontWeight: '800', fontSize: 14 }}>
                      {buyT ? 'Buy' : 'Sell'} {t.usd != null ? formatUsd(t.usd) : ''}
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>
                      {t.tokenAmount != null ? `${formatCompact(t.tokenAmount)} ${symbol}` : ''}
                      {t.priceUsd != null ? ` at ${formatPrice(t.priceUsd)}` : ''}
                      {t.wallet ? ` · ${shortAddress(t.wallet, 4)}` : ''}
                    </Text>
                  </View>
                  <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '600' }}>{formatAgo(t.time, now)}</Text>
                </Pressable>
              );
            })
          )}
        </Card>
      )}

      {live && stats && (
        <Card>
          <Label>Market</Label>
          <KeyValue k="Price" v={formatPrice(stats.price)} strong />
          <KeyValue k="Market cap" v={formatCompactUsd(stats.marketCap)} />
          <KeyValue k="Fully diluted value" v={formatCompactUsd(stats.fdv)} />
          <KeyValue k="Liquidity" v={formatCompactUsd(stats.liquidity)} />
          <KeyValue k="24h volume" v={formatCompactUsd(stats.periods['24h']?.volume)} />
          <KeyValue k="Holders" v={stats.holders != null ? stats.holders.toLocaleString('en-US') : '–'} />
          <KeyValue k="Circulating supply" v={formatCompact(stats.circSupply)} />
          <KeyValue k="Total supply" v={formatCompact(stats.totalSupply)} />
          {stats.createdAt && <KeyValue k="Trading for" v={formatAge(stats.createdAt)} />}
          {stats.launchpad && <KeyValue k="Launched on" v={stats.launchpad} />}
        </Card>
      )}

      {live && stats && (stats.periods['24h'] || stats.periods['1h']) && (
        <Card>
          <Label>Trading activity</Label>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {PERIODS.map((k) => (
              <Chip key={k} label={k} selected={k === period} onPress={() => setPeriod(k)} />
            ))}
          </View>
          {p ? (
            <>
              <KeyValue
                k="Price change"
                v={p.priceChange != null ? formatChange(p.priceChange) : '–'}
                color={p.priceChange == null ? undefined : p.priceChange >= 0 ? colors.accent : colors.danger}
                strong
              />
              <KeyValue k="Volume" v={formatCompactUsd(p.volume)} />
              <KeyValue k="Traders" v={p.traders != null ? p.traders.toLocaleString('en-US') : '–'} />
              <KeyValue k="Buys / sells" v={`${buys.toLocaleString('en-US')} / ${sells.toLocaleString('en-US')}`} />
              {buys + sells > 0 && (
                <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 4 }}>
                  <View style={{ flex: buys, backgroundColor: colors.accent }} />
                  <View style={{ flex: sells, backgroundColor: colors.danger }} />
                </View>
              )}
            </>
          ) : (
            <Body muted style={{ fontSize: 13 }}>No trades in this window.</Body>
          )}
        </Card>
      )}

      {live && stats && stats.source === 'jupiter' && !isSol && (
        <Card>
          <Label>Safety checks</Label>
          <Check ok={stats.verified} label="Verified by Jupiter" />
          <Check ok={stats.mintAuthorityDisabled} label="Nobody can mint more" />
          <Check ok={stats.freezeAuthorityDisabled} label="Nobody can freeze your coins" />
          <Check
            ok={stats.topHoldersPercent == null ? null : stats.topHoldersPercent < 30}
            label="Top 10 holders own"
            detail={stats.topHoldersPercent != null ? `${stats.topHoldersPercent.toFixed(1)}%` : '–'}
          />
          {stats.organicScore != null && (
            <Check ok={stats.organicScore >= 50} label="Organic trading score" detail={`${Math.round(stats.organicScore)}/100`} />
          )}
          <Body muted style={{ fontSize: 12 }}>These are hints from public data, not a guarantee. New and small tokens move fast.</Body>
        </Card>
      )}

      {live && stats && (stats.website || stats.twitter || stats.telegram || stats.tags.length > 0) && (
        <Card>
          <Label>Links</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {stats.website && <Button title="Website" icon="globe-outline" variant="secondary" onPress={() => open(stats.website)} />}
            {stats.twitter && <Button title="X" icon="logo-twitter" variant="secondary" onPress={() => open(stats.twitter)} />}
            {stats.telegram && <Button title="Telegram" icon="paper-plane-outline" variant="secondary" onPress={() => open(stats.telegram)} />}
          </View>
          {stats.tags.length > 0 && <Body muted style={{ fontSize: 12 }}>Tags: {stats.tags.join(', ')}</Body>}
        </Card>
      )}

      <Card>
        <Label>Details</Label>
        {row && <KeyValue k="Decimals" v={String(row.decimals)} />}
        {!isSol && <KeyValue k="Token address" v={shortAddress(mint, 6)} />}
        {row?.holding && <KeyValue k="Token program" v={row.holding.programId.startsWith('TokenzQd') ? 'Token-2022' : 'SPL Token'} />}
        {!isSol && <Button title={copied ? 'Copied' : 'Copy token address'} icon={copied ? 'checkmark' : 'copy-outline'} variant="secondary" onPress={copyMint} />}
        <Button
          title="View on Solana Explorer"
          icon="open-outline"
          variant="ghost"
          onPress={() => Linking.openURL(explorerAddressUrl(isSol ? publicKey?.toBase58() ?? '' : mint, network.id))}
        />
        {row?.custom && amount === 0n && <Button title="Remove from my list" icon="trash-outline" variant="ghost" onPress={remove} />}
      </Card>
      {!live && <Body muted style={{ fontSize: 13 }}>Prices, charts and stats show on Mainnet only. Coins on {network.id} are for testing.</Body>}
      <View style={{ height: 12 }} />
      {live && <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center' }}>Data from DexScreener, Jupiter and GeckoTerminal, all free. It can lag the market by a few seconds.</Text>}
    </Screen>
  );
}
