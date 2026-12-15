import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Banner, Body, Button, Card, KeyValue, Label, Screen, Title } from '../components/ui';
import { colors } from '../components/theme';
import { useWallet } from '../state/WalletContext';
import { formatAmount } from '../lib/amount';
import { closeEmptyTokenAccounts, CLOSE_BATCH, DEFAULT_FEE_LAMPORTS, EmptyTokenAccount, findEmptyTokenAccounts, friendlyError, suggestPriorityFee } from '../lib/solana';
import { featuredTokens, knownToken, shortAddress } from '../lib/tokens';
import { explorerTxUrl } from '../lib/networks';

/**
 * Every token account holds a small SOL deposit (about 0.002 SOL). Once a token is sold or sent away,
 * the empty account keeps that deposit. Closing it gives the SOL back. Your own tokens are left alone.
 */
export default function Cleanup() {
  const { connection, publicKey, network, settings, withSigner, refresh } = useWallet();
  const [list, setList] = useState<EmptyTokenAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ closed: EmptyTokenAccount[]; failed: EmptyTokenAccount[]; signatures: string[] } | null>(null);

  const load = useCallback(async () => {
    if (!publicKey) return;
    setError(null);
    try {
      setList(await findEmptyTokenAccounts(connection, publicKey, featuredTokens(settings.network).map((t) => t.mint)));
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [connection, publicKey, settings.network]);

  useEffect(() => {
    load();
  }, [load]);

  const total = (list ?? []).reduce((sum, a) => sum + a.lamports, 0n);
  const txCount = Math.ceil((list?.length ?? 0) / CLOSE_BATCH);
  const fees = DEFAULT_FEE_LAMPORTS * BigInt(txCount);
  const name = (mint: string) => knownToken(settings.network, mint)?.symbol ?? shortAddress(mint);

  const run = async () => {
    if (!list?.length) return;
    setBusy(true);
    setError(null);
    try {
      const priority = await suggestPriorityFee(connection, network.isMainnet);
      const r = await withSigner(`Close ${list.length} empty token account${list.length === 1 ? '' : 's'}`, (signer) =>
        closeEmptyTokenAccounts(connection, signer, list, priority),
      );
      if (r) {
        if (r.closed.length) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setResult(r);
        refresh();
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    const back = result.closed.reduce((s, a) => s + a.lamports, 0n);
    return (
      <Screen>
        <Title>{result.closed.length ? 'SOL is back in your wallet' : 'Nothing was closed'}</Title>
        {result.closed.length > 0 && (
          <Body>
            Closed {result.closed.length} empty account{result.closed.length === 1 ? '' : 's'} and got back about {formatAmount(back, 9, 6)} SOL.
          </Body>
        )}
        {result.failed.length > 0 && (
          <Banner kind="warn">
            {result.failed.length} account{result.failed.length === 1 ? '' : 's'} couldn't be closed. Some tokens don't allow it. Nothing was lost.
          </Banner>
        )}
        {result.signatures[0] && (
          <Button title="View on Solana Explorer" icon="open-outline" variant="secondary" onPress={() => Linking.openURL(explorerTxUrl(result.signatures[0], network.id))} />
        )}
        <Button title="Done" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Body muted>
        Each token you've ever held keeps a small SOL deposit in its account. When the balance is zero you can close the account and get that SOL back.
        Your own tokens (KILE, JESUS) are kept.
      </Body>
      {list == null && !error && (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <ActivityIndicator color={colors.primary} />
          <Body muted>Looking for empty accounts…</Body>
        </View>
      )}
      {list && list.length === 0 && (
        <Card>
          <Body>No empty token accounts. Nothing to get back right now.</Body>
        </Card>
      )}
      {list && list.length > 0 && (
        <Card>
          <Label>Empty accounts</Label>
          {list.slice(0, 12).map((a) => (
            <KeyValue key={a.address} k={name(a.mint)} v={`${formatAmount(a.lamports, 9, 6)} SOL`} />
          ))}
          {list.length > 12 && <Body muted style={{ fontSize: 13 }}>and {list.length - 12} more</Body>}
          <KeyValue k="You get back about" v={`${formatAmount(total, 9, 6)} SOL`} strong />
          <KeyValue k="Network fee" v={`${formatAmount(fees, 9)} SOL`} />
          <Button
            title={`Close ${list.length} and get SOL back`}
            icon="sparkles-outline"
            loading={busy}
            onPress={run}
          />
        </Card>
      )}
      {error && <Banner kind="danger">{error}</Banner>}
    </Screen>
  );
}
