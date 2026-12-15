import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Banner, Body, Button, Card, Chip, KeyValue, Label, Screen, Title, Input } from '../components/ui';
import { TokenPicker, TokenSelect } from '../components/TokenPicker';
import { colors } from '../components/theme';
import { useWallet } from '../state/WalletContext';
import { useBalances, TokenRow } from '../state/useBalances';
import { formatAmount, parseAmount, toInputString } from '../lib/amount';
import { executeSwap, getSwapQuote, QUOTE_TTL_MS, SwapQuote, toJupiterMint } from '../lib/jupiter';
import { friendlyError } from '../lib/solana';
import { explorerTxUrl } from '../lib/networks';
import { knownTokens, NATIVE_SOL, WSOL_MINT } from '../lib/tokens';

/** Keeps this much SOL back when swapping "max" SOL, for fees and token-account rent. */
const SOL_RESERVE = 10_000_000n; // 0.01 SOL

export default function Swap() {
  const { connection, publicKey, network, settings, jupiterKey, withSigner, refresh } = useWallet();
  const { rows } = useBalances();
  // Buy and Sell open this screen with the two tokens already picked.
  const params = useLocalSearchParams<{ from?: string; to?: string; mode?: 'buy' | 'sell' }>();
  const navigation = useNavigation();
  const [fromMint, setFromMint] = useState(params.from || NATIVE_SOL);
  const [toMint, setToMint] = useState<string | null>(params.to || null);
  const [amountText, setAmountText] = useState('');
  const [picker, setPicker] = useState<'from' | 'to' | null>(null);
  const [quote, setQuote] = useState<SwapQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneSig, setDoneSig] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const reqId = useRef(0);

  const held = useMemo(() => (rows ?? []).filter((r) => r.mint === NATIVE_SOL || r.amount > 0n), [rows]);
  // Destination choices: SOL, the usual tokens, plus anything already in the wallet or added by hand.
  const destinations = useMemo(() => {
    const list: TokenRow[] = [...(rows ?? [])];
    for (const t of knownTokens(settings.network)) {
      if (t.mint === WSOL_MINT) continue;
      if (!list.some((r) => r.mint === t.mint)) list.push({ ...t, amount: 0n });
    }
    return list;
  }, [rows, settings.network]);

  const from = (rows ?? []).find((r) => r.mint === fromMint);

  React.useLayoutEffect(() => {
    const target = params.mode === 'sell' ? from : destinations.find((r) => r.mint === toMint);
    if (params.mode && target) navigation.setOptions({ title: `${params.mode === 'buy' ? 'Buy' : 'Sell'} ${target.symbol}` });
  }, [navigation, params.mode, from?.symbol, toMint, destinations]);
  const to = destinations.find((r) => r.mint === toMint);
  const amount = from ? parseAmount(amountText, from.decimals) : null;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Fetch a quote shortly after the user stops typing.
  useEffect(() => {
    setQuote(null);
    setError(null);
    if (!network.canSwap || !publicKey || !from || !to || amount == null || amount <= 0n) return;
    if (toJupiterMint(from.mint) === toJupiterMint(to.mint)) return setError('Pick two different tokens.');
    if (amount > from.amount) return setError(`You only have ${formatAmount(from.amount, from.decimals)} ${from.symbol}.`);
    const id = ++reqId.current;
    const timer = setTimeout(async () => {
      setQuoting(true);
      try {
        const q = await getSwapQuote({
          inputMint: from.mint,
          outputMint: to.mint,
          amount,
          slippageBps: settings.slippageBps,
          taker: publicKey,
          apiKey: jupiterKey ?? undefined,
        });
        if (id === reqId.current) setQuote(q);
      } catch (e) {
        if (id === reqId.current) setError(friendlyError(e));
      } finally {
        if (id === reqId.current) setQuoting(false);
      }
    }, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromMint, toMint, amountText, settings.slippageBps, jupiterKey, network.canSwap, publicKey?.toBase58(), from?.amount]);

  if (!network.canSwap) {
    return (
      <Screen>
        <Title>Swaps work on Mainnet only</Title>
        <Body muted>
          Swaps go through Jupiter, which only trades real tokens on Solana Mainnet. You're on {network.label}. Switch the network in Settings when
          you're ready to swap real coins.
        </Body>
        <Button title="Open Settings" icon="settings-outline" variant="secondary" onPress={() => router.replace('/settings')} />
      </Screen>
    );
  }

  const stale = quote ? now - quote.fetchedAt > QUOTE_TTL_MS : false;
  const impact = quote?.priceImpactPct ?? 0;

  const setMax = () => {
    if (!from) return;
    const max = from.mint === NATIVE_SOL ? from.amount - SOL_RESERVE : from.amount;
    setAmountText(max > 0n ? toInputString(max, from.decimals) : '0');
  };

  /** Fills in a share of what you hold, e.g. 0.5 for half. */
  const setShare = (share: number) => {
    if (!from) return;
    const base = from.mint === NATIVE_SOL ? from.amount - SOL_RESERVE : from.amount;
    const part = (base * BigInt(Math.round(share * 100))) / 100n;
    setAmountText(part > 0n ? toInputString(part, from.decimals) : '0');
  };

  const flip = () => {
    if (!toMint) return;
    const held = (rows ?? []).some((r) => r.mint === toMint && (r.mint === NATIVE_SOL || r.amount > 0n));
    if (!held) return setError(`You don't hold any ${to?.symbol} to swap from.`);
    setToMint(fromMint);
    setFromMint(toMint);
    setAmountText('');
  };

  const refetch = () => setAmountText((t) => (t.endsWith(' ') ? t.trim() : t + ' '));

  const confirm = async () => {
    if (!quote || !from || !to) return;
    setBusy(true);
    setError(null);
    try {
      const sig = await withSigner(`Swap ${formatAmount(quote.inAmount, from.decimals)} ${from.symbol} for ${to.symbol}`, (signer) =>
        executeSwap({ connection, quote, signer, apiKey: jupiterKey ?? undefined }),
      );
      if (sig) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setDoneSig(sig);
        refresh();
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  if (doneSig && quote && from && to) {
    return (
      <Screen>
        <Title>Swap sent</Title>
        <Body>
          You swapped {formatAmount(quote.inAmount, from.decimals)} {from.symbol} for about {formatAmount(quote.outAmount, to.decimals)} {to.symbol}.
        </Body>
        <Button title="View on Solana Explorer" icon="open-outline" variant="secondary" onPress={() => Linking.openURL(explorerTxUrl(doneSig, network.id))} />
        <Button title="Done" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Label>You pay</Label>
      <TokenSelect row={from} onPress={() => setPicker('from')} />
      <Input
        value={amountText.trim()}
        onChangeText={setAmountText}
        placeholder="0.0"
        keyboardType="decimal-pad"
        right={<Button title="Max" variant="ghost" onPress={setMax} style={{ paddingHorizontal: 8 }} />}
      />
      {from && from.amount > 0n && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label="25%" onPress={() => setShare(0.25)} />
          <Chip label="50%" onPress={() => setShare(0.5)} />
          <Chip label="75%" onPress={() => setShare(0.75)} />
          <Chip label="Max" onPress={setMax} />
        </View>
      )}
      <Button title="Switch direction" icon="swap-vertical" variant="ghost" onPress={flip} />
      <Label>You get</Label>
      <TokenSelect row={to} onPress={() => setPicker('to')} />

      {quoting && (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <ActivityIndicator color={colors.primary} />
          <Body muted>Finding the best price…</Body>
        </View>
      )}

      {quote && to && from && (
        <Card>
          <KeyValue k="You get about" v={`${formatAmount(quote.outAmount, to.decimals, 6)} ${to.symbol}`} strong />
          <KeyValue k="At least" v={`${formatAmount(quote.minOut, to.decimals, 6)} ${to.symbol}`} />
          <KeyValue k="Price impact" v={`${impact.toFixed(2)}%`} color={impact > 5 ? colors.danger : impact > 1 ? colors.warn : undefined} />
          <KeyValue k="Max slippage" v={`${(quote.slippageBps / 100).toFixed(2)}%`} />
          {quote.routeLabels.length > 0 && <KeyValue k="Route" v={quote.routeLabels.join(' → ')} />}
          {impact > 5 && <Banner kind="danger">This trade moves the price a lot. You'd lose over 5% to the trade itself.</Banner>}
          {impact > 1 && impact <= 5 && <Banner kind="warn">Price impact is over 1%. A smaller amount may get a better rate.</Banner>}
          {stale ? (
            <Button title="Price is old, get a new one" icon="refresh" variant="secondary" onPress={refetch} />
          ) : (
            <Button
              title={params.mode === 'buy' && to ? `Buy ${to.symbol}` : params.mode === 'sell' && from ? `Sell ${from.symbol}` : 'Confirm swap'}
              icon="swap-horizontal"
              loading={busy}
              onPress={confirm}
            />
          )}
        </Card>
      )}
      {error && <Banner kind="danger">{error}</Banner>}
      {!jupiterKey && (
        <Body muted style={{ fontSize: 12 }}>
          Using Jupiter's free keyless service, which Jupiter is phasing out. Add a free Jupiter API key in Settings to keep swaps working.
        </Body>
      )}

      <TokenPicker
        visible={picker === 'from'}
        rows={held}
        onPick={(r) => setFromMint(r.mint)}
        onClose={() => setPicker(null)}
        title="Swap from"
      />
      <TokenPicker
        visible={picker === 'to'}
        rows={destinations.filter((r) => r.mint !== fromMint)}
        onPick={(r) => setToMint(r.mint)}
        onClose={() => setPicker(null)}
        title="Swap to"
      />
    </Screen>
  );
}
