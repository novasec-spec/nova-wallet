import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { PublicKey } from '@solana/web3.js';
import { Banner, Body, Button, Card, Chip, IconButton, Input, KeyValue, Label, Screen, Title } from '../components/ui';
import { TokenPicker, TokenSelect } from '../components/TokenPicker';
import { colors } from '../components/theme';
import { useWallet } from '../state/WalletContext';
import { useBalances, TokenRow } from '../state/useBalances';
import { contactPick, scanResult } from '../state/stores';
import { formatAmount, parseAmount, toInputString } from '../lib/amount';
import {
  DEFAULT_FEE_LAMPORTS,
  buildTransaction,
  estimateFee,
  friendlyError,
  parseAddress,
  planSend,
  signAndSend,
  suggestPriorityFee,
  SendPlan,
} from '../lib/solana';
import { explorerTxUrl } from '../lib/networks';
import { NATIVE_SOL, shortAddress } from '../lib/tokens';

type Review = {
  to: PublicKey;
  amount: bigint;
  row: TokenRow;
  plan: SendPlan;
  feeLamports: bigint;
  priority: number;
};

export default function Send() {
  const params = useLocalSearchParams<{ mint?: string; to?: string }>();
  const { connection, publicKey, network, withSigner, refresh, settings, updateSettings } = useWallet();
  const { rows } = useBalances();
  const spendable = useMemo(() => (rows ?? []).filter((r) => r.mint === NATIVE_SOL || (r.holding && r.amount > 0n)), [rows]);
  const [mint, setMint] = useState<string>(params.mint ?? NATIVE_SOL);
  const [to, setTo] = useState(params.to ?? '');
  const [amountText, setAmountText] = useState('');
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [sentSig, setSentSig] = useState<string | null>(null);
  const [contactName, setContactName] = useState('');
  const [contactSaved, setContactSaved] = useState(false);
  const contacts = settings.contacts ?? [];

  const row = spendable.find((r) => r.mint === mint) ?? (rows ?? []).find((r) => r.mint === mint);
  const sol = rows?.[0];

  useFocusEffect(
    useCallback(() => {
      if (contactPick.value) {
        setTo(contactPick.value);
        contactPick.value = null;
      }
      const scanned = scanResult.value;
      if (!scanned) return;
      scanResult.value = null;
      setTo(scanned.address);
      if (scanned.splToken) setMint(scanned.splToken);
      if (scanned.amount) setAmountText(scanned.amount);
      setReview(null);
    }, []),
  );

  useEffect(() => setReview(null), [mint, to, amountText]);

  const toKey = parseAddress(to);
  const amount = row ? parseAmount(amountText, row.decimals) : null;
  const addressError = to.length > 0 && !toKey ? "That isn't a valid Solana address." : null;
  const contact = toKey ? contacts.find((c) => c.address === toKey.toBase58()) : undefined;

  const setMax = () => {
    if (!row) return;
    if (row.mint === NATIVE_SOL) {
      const max = row.amount - DEFAULT_FEE_LAMPORTS * 2n;
      setAmountText(max > 0n ? toInputString(max, 9) : '0');
    } else setAmountText(toInputString(row.amount, row.decimals));
  };

  const prepare = async () => {
    if (!publicKey || !row || !toKey || amount == null) return;
    setError(null);
    if (amount <= 0n) return setError('Enter an amount above zero.');
    if (amount > row.amount) return setError(`You only have ${formatAmount(row.amount, row.decimals)} ${row.symbol}.`);
    setBusy(true);
    try {
      const priority = await suggestPriorityFee(connection, network.isMainnet);
      const plan = await planSend(connection, { from: publicKey, to: toKey, mint: row.mint, amount, holding: row.holding, priorityMicroLamports: priority });
      const { blockhash } = await connection.getLatestBlockhash('confirmed');
      const feeLamports = await estimateFee(connection, buildTransaction(publicKey, plan.instructions, blockhash));
      const solNeeded = feeLamports + plan.rentLamports + (row.mint === NATIVE_SOL ? amount : 0n);
      if (sol && solNeeded > sol.amount) {
        throw new Error(`You need ${formatAmount(solNeeded, 9)} SOL for this, including network costs, but have ${formatAmount(sol.amount, 9)} SOL.`);
      }
      setReview({ to: toKey, amount, row, plan, feeLamports, priority });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!review || !publicKey) return;
    setBusy(true);
    setError(null);
    try {
      const sig = await withSigner(`Send ${formatAmount(review.amount, review.row.decimals)} ${review.row.symbol}`, async (signer) => {
        // Rebuild with a fresh blockhash and fresh account checks right before signing.
        const plan = await planSend(connection, {
          from: publicKey,
          to: review.to,
          mint: review.row.mint,
          amount: review.amount,
          holding: review.row.holding,
          priorityMicroLamports: review.priority,
        });
        const latest = await connection.getLatestBlockhash('confirmed');
        const tx = buildTransaction(publicKey, plan.instructions, latest.blockhash);
        return signAndSend(connection, tx, signer, latest.lastValidBlockHeight);
      });
      if (sig) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setSentSig(sig);
        refresh();
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  if (sentSig && review) {
    return (
      <Screen>
        <Title>Sent</Title>
        <Body>
          {formatAmount(review.amount, review.row.decimals)} {review.row.symbol} went to {contact ? contact.name : shortAddress(review.to.toBase58(), 6)}.
        </Body>
        <Button title="View on Solana Explorer" icon="open-outline" variant="secondary" onPress={() => Linking.openURL(explorerTxUrl(sentSig, network.id))} />
        {!contact && !contactSaved && (
          <Card>
            <Label>Save this address</Label>
            <Input value={contactName} onChangeText={setContactName} placeholder="Name, e.g. Brian" autoCapitalize="words" />
            <Button
              title="Save to address book"
              icon="person-add-outline"
              variant="secondary"
              disabled={!contactName.trim()}
              onPress={async () => {
                await updateSettings({ contacts: [...contacts, { name: contactName.trim().slice(0, 40), address: review.to.toBase58() }] });
                setContactSaved(true);
              }}
            />
          </Card>
        )}
        {contactSaved && <Body muted>Saved to your address book.</Body>}
        <Button title="Done" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      {network.isMainnet && <Banner kind="danger" title="Real money">Sends on Mainnet are final. Nobody can reverse a send to a wrong address.</Banner>}
      <Label>Token</Label>
      <TokenSelect row={row} onPress={() => setPicker(true)} />
      <Label>To</Label>
      <Input
        value={to}
        onChangeText={(t) => setTo(t.trim())}
        placeholder="Solana address"
        right={
          <View style={{ flexDirection: 'row' }}>
            <IconButton icon="people-outline" label="Address book" onPress={() => router.push({ pathname: '/contacts', params: { pick: '1' } })} />
            <IconButton icon="clipboard-outline" label="Paste" onPress={async () => setTo((await Clipboard.getStringAsync()).trim())} />
            <IconButton icon="qr-code-outline" label="Scan QR code" onPress={() => router.push('/scan')} />
          </View>
        }
      />
      {contact && (
        <Body style={{ color: colors.accent, fontSize: 13 }}>Sending to {contact.name} from your address book.</Body>
      )}
      {!to && contacts.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {contacts.slice(0, 6).map((c) => (
            <Chip key={c.address} label={c.name} onPress={() => setTo(c.address)} />
          ))}
        </View>
      )}
      {addressError && <Body style={{ color: colors.danger, fontSize: 13 }}>{addressError}</Body>}
      <Label>Amount</Label>
      <Input
        value={amountText}
        onChangeText={setAmountText}
        placeholder="0.0"
        keyboardType="decimal-pad"
        right={<Button title="Max" variant="ghost" onPress={setMax} style={{ paddingHorizontal: 8 }} />}
      />
      {row && amountText.length > 0 && amount == null && (
        <Body style={{ color: colors.danger, fontSize: 13 }}>Use a number with at most {row.decimals} decimals.</Body>
      )}

      {review && (
        <Card>
          <Label>Check before you send</Label>
          <KeyValue k="Network" v={network.label} color={network.isMainnet ? colors.danger : colors.accent} />
          <KeyValue k="Sending" v={`${formatAmount(review.amount, review.row.decimals)} ${review.row.symbol}`} strong />
          {contact && <KeyValue k="Contact" v={contact.name} strong />}
          <KeyValue k="To" v={review.to.toBase58()} />
          <KeyValue k="Network fee" v={`${formatAmount(review.feeLamports, 9)} SOL`} />
          {review.plan.createsTokenAccount && (
            <KeyValue k="Opening their token account" v={`${formatAmount(review.plan.rentLamports, 9)} SOL`} />
          )}
          {review.plan.createsTokenAccount && (
            <Body muted style={{ fontSize: 13 }}>
              This address has never held {review.row.symbol}, so a small one-time SOL deposit opens a {review.row.symbol} account for it.
            </Body>
          )}
          {review.plan.warnings.map((w) => (
            <Banner key={w} kind="warn">{w}</Banner>
          ))}
          <Button
            title={network.isMainnet ? 'Send real coins' : 'Confirm and send'}
            icon="paper-plane"
            variant={network.isMainnet ? 'danger' : 'primary'}
            loading={busy}
            onPress={confirm}
          />
        </Card>
      )}
      {error && <Banner kind="danger">{error}</Banner>}
      {!review && <Button title="Review" loading={busy} disabled={!row || !toKey || amount == null} onPress={prepare} />}
      <TokenPicker visible={picker} rows={spendable} onPick={(r) => setMint(r.mint)} onClose={() => setPicker(false)} />
    </Screen>
  );
}
