import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Body, Button, Card, Chip, KeyValue, Label, Screen, TokenAvatar } from '../components/ui';
import { GlassOrb, GlassPill, LiquidCard } from '../components/glass';
import { PriceChart } from '../components/PriceChart';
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
  fetchChart,
  fetchTokenStats,
  formatAge,
  formatCompact,
  formatCompactUsd,
  formatPrice,
  rangeChange,
  TokenStats,
} from '../lib/market';
import { explorerAddressUrl } from '../lib/networks';
import { isFeatured, knownToken, NATIVE_SOL, shortAddress } from '../lib/tokens';
import type { TokenRow } from '../state/useBalances';

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const PERIODS = ['5m', '1h', '6h', '24h'] as const;
const RANGE_LABEL: Record<ChartRange, string> = { '1H': 'past hour', '1D': 'past day', '1W': 'past week', '1M': 'past month', '1Y': 'past year' };

function timeLabel(t: number, range: ChartRange) {
  const d = new Date(t * 1000);
  if (range === '1H' || range === '1D') return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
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
  const { network, settings, updateSettings, publicKey, jupiterKey } = useWallet();
  const { rows } = useBalances();
  const [stats, setStats] = useState<TokenStats | null>(null);
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [range, setRange] = useState<ChartRange>('1D');
  const [points, setPoints] = useState<ChartPoint[]>([]);
  const [chartLoading, setChartLoading] = useState(false);
  const [scrub, setScrub] = useState<ChartPoint | null>(null);
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>('24h');
  const [copied, setCopied] = useState(false);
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
  const loadChart = useCallback(
    async (force = false) => {
      if (!live) return;
      setChartLoading(true);
      setPoints(await fetchChart(mint, range, force));
      setChartLoading(false);
    },
    [mint, range, live],
  );
  useEffect(() => {
    loadChart();
  }, [loadChart]);
  useFocusEffect(
    useCallback(() => {
      loadStats();
      const a = setInterval(() => loadStats(true), 15_000);
      const b = setInterval(() => loadChart(true), 60_000);
      return () => {
        clearInterval(a);
        clearInterval(b);
      };
    }, [loadStats, loadChart]),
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

  const change = useMemo(() => rangeChange(points), [points]);

  if (!row && !stats) {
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
  const symbol = row?.symbol ?? stats?.symbol ?? shortAddress(mint);
  const name = row?.name ?? stats?.name ?? 'Token';
  const icon = row?.icon ?? stats?.icon;
  const amount = row?.amount ?? 0n;
  const livePrice = stats?.price ?? price?.usd ?? null;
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
            <Text style={{ color: '#fff', fontSize: 36, fontWeight: '800', marginTop: 14, letterSpacing: -0.5 }}>{formatPrice(shownPrice)}</Text>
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
          <View style={{ marginHorizontal: -4 }}>
            {chartLoading && points.length === 0 ? (
              <View style={{ height: 200, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : points.length > 1 ? (
              <PriceChart points={points} color={lineColor} onScrub={setScrub} />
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
      {live && <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center' }}>Data from Jupiter and GeckoTerminal. It can lag the market a little.</Text>}
    </Screen>
  );
}
