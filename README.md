# NovaWallet

A personal, self-custody Solana wallet for Android, built with Expo (React Native + TypeScript).
Your keys are made and kept on your phone. There is no server: the app talks straight to a Solana RPC node, and to Jupiter for swaps.

## What it does

- **Create or import a wallet**: a new 12 or 24-word recovery phrase (with a 3-word check), or import a phrase or a private key from Phantom, Solflare or the Solana CLI. Uses the same address path as Phantom (`m/44'/501'/0'/0'`), so the same phrase gives the same address.
- **Lock**: a 6-digit PIN, plus fingerprint or face unlock if your phone has it. Locks itself after a minute in the background (you can change that). Too many wrong PINs locks you out for a while, doubling each time.
- **Balances**: SOL and every SPL token you hold (classic Token program and Token-2022), with names from on-chain metadata. Add any token by its mint address, like your own $KILE, so it shows even before you hold it.
- **Receive**: your address as a QR code, with copy and share.
- **Send**: SOL or any token, by pasting or scanning an address (plain address or a `solana:` Solana Pay link). It opens the receiver's token account if they don't have one, shows the network fee and that extra cost before you confirm, and asks for your PIN or fingerprint to sign.
- **Swap**: any token for any other through Jupiter, with the expected amount, the minimum you'll get, price impact warnings and slippage you can set. Mainnet only, because that's where Jupiter trades.
- **Activity**: your recent transactions with links to Solana Explorer.
- **Dollar values** (new in 1.1): on Mainnet each token shows its USD price, 24-hour change and value, with your total on the home card. Prices come from Jupiter's free Price API and refresh about once a minute.
- **Token details** (new in 1.1): tap a token for its price, amount, decimals, address and program, an Explorer link, and Send, Receive and Swap buttons.
- **Address book** (new in 1.1): save names for addresses you send to, pick them on the Send screen, and save a new address right after sending.
- **Hide amounts** (new in 1.1): an eye button on the home card (or Settings) hides balances when someone is looking.
- **Liquid glass look** (new in 1.1): glass cards, a glowing gradient balance card, round glass action buttons and a new app icon.
- **Your own tokens** (new in 1.2): KILE (`AvaP5DWaVbzR2ivd43XpGZhGNgpKmfqSBaAXTTBhBe5E`) and JESUS (`4nC51sNqm5NbJYUea3GvdEGRYr8PTU7EfHkWVmFTpump`) are built in on Mainnet. They always show in the wallet, at the top, even before you hold any. Edit `FEATURED_TOKENS` in `src/lib/tokens.ts` to change them.
- **Buy and Sell** (new in 1.2): every token page on Mainnet has Buy (with SOL) and Sell (for SOL) buttons that open Swap ready to go. Swap also has 25%, 50%, 75% and Max buttons. Buying or selling a token only works once it has a market (a liquidity pool) that Jupiter can trade.
- **Market tab** (new in 1.2): prices and 24-hour change for your tokens and popular Solana tokens. Paste any token address to open it and buy it.
- **Get SOL back** (new in 1.2): Settings finds token accounts you've emptied and closes them, returning the ~0.002 SOL deposit each one holds. Your own tokens are left alone.
- **Ask for an amount** (new in 1.2): Receive can show a Solana Pay QR code and link for a set amount of SOL or any token, which most wallets fill in when they scan it.
- **Live token pages** (new in 1.3): tap any token for a live price chart (1H, 1D, 1W, 1M, 1Y; drag your finger along it to read any point), market cap, FDV, liquidity, 24h volume, holders, circulating and total supply, how long it has traded, buys and sells and traders over 5m/1h/6h/24h, safety checks (verified, mint and freeze authority, top 10 holders' share, organic score), and its website, X and Telegram links. Price and stats refresh every 15 seconds and the chart every minute while the page is open. Data comes from Jupiter's token API, with GeckoTerminal for price history and as a backup.
- **Live balances** (new in 1.3): while the wallet is open and unlocked it listens for changes to your address and token accounts and updates within a second or two of coins arriving, with a 30-second refresh as a backup. A green "Live" pill shows on the balance card.
- **Search, trending and watchlist** (new in 1.3): the Market tab searches every Solana token by name or symbol (verified ones first), shows the top 20 trending tokens over 1h, 6h or 24h, and a watchlist of tokens you star on their page.
- **DexScreener-style trading view** (new in 1.4): every token page shows its main trading pair from DexScreener: live price in USD and SOL, 5m/1h/6h/24h price change, 24h volume, market cap, FDV, liquidity in dollars plus how much of the token and SOL sit in the pool, 24h buys and sells, and the pair's age, with a link to the pair on DexScreener. The chart switches between a line and green and red candlesticks (touch a candle for open, high, low and close) and has a 4H range. A Recent trades list shows the latest buys and sells with size, price and wallet; tap one to see it on the explorer. The pair updates every 10 seconds, trades every 15 and the chart every 30, with no pulling to refresh.
- **Second-by-second market** (new in 1.5): on a token page the app listens to the token's main pool on Solana itself (over the RPC websocket) and shows each buy and sell the moment it's confirmed, usually within a second. New trades slide in and glow green or red. The price rolls to each new value and flashes, and the chart's newest candle or line point moves every second, with a pulsing dot on the live price. DexScreener is checked every 2 seconds as well, and GeckoTerminal fills in older trades every 15.
- **New start-up** (new in 1.5): a dark splash screen with the glowing NovaWallet orb instead of the default one, then a short animated intro into the app. Screens slide in, tabs glide, and list rows redraw less.
- **Networks**: Devnet (the default, with a free test-SOL airdrop button), Testnet and Mainnet, plus your own RPC URL per network. Since 1.2 there are no extra "real money" banners on Mainnet; every send and swap still shows a review screen and asks for your PIN or fingerprint before it signs.

## How your keys are kept safe

- The recovery phrase or private key is stored with `expo-secure-store`, which on Android encrypts it with a key held in the Android Keystore. It's set to `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, so it never leaves the phone in a backup, and `allowBackup` is off.
- The key is only read from storage at the moment you sign, after your PIN or fingerprint, and isn't kept in memory between signs. Since 1.1 the signing key worked out from your phrase is saved next to the phrase, under the same encryption, so sending doesn't redo that slow step every time.
- The app never logs, uploads or sends the phrase or key anywhere. Only signed transactions leave the phone.
- Screenshots and screen recording are blocked on the screens that show the phrase.
- Before signing a swap that Jupiter built, the app checks that your wallet is the one signing it and simulates it, and stops if it would fail.
- The PIN is stored as a salted PBKDF2-SHA256 hash, never as the PIN itself. Since 1.1 it uses 2,000 rounds instead of 60,000, so unlocking is near instant; the real guard is the lockout after wrong tries, since the hash sits in the same encrypted storage as the phrase. A PIN saved by 1.0 is checked the old slow way once, then saved the new way. Weak PINs like 123456 or 111111 are refused.

**Write your recovery phrase on paper and keep it offline.** If you lose the phone and the phrase, nobody can get the coins back, including you.

## Build the APK

You need Node 20 or newer.

```bash
npm install
npm run typecheck
npm test
```

### Option 1: EAS Build (easiest, builds in Expo's cloud)

```bash
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview
```

It gives you a link to download the APK. The `preview` profile in `eas.json` makes an installable APK.

### Option 2: on your Ubuntu laptop

Needs JDK 17 and the Android SDK (Android Studio installs both; set `ANDROID_HOME`).

```bash
npx expo prebuild --platform android
cd android
./gradlew assembleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
```

That APK is signed with the debug key, which is fine for trying it out. For a wallet you'll keep using, make your own keystore once and keep it safe, because Android only installs an update signed with the same key:

```bash
keytool -genkeypair -v -keystore novawallet.keystore -alias novawallet -keyalg RSA -keysize 2048 -validity 10000
```

Then copy it to `android/app/release.keystore`, add these lines to `android/gradle.properties`, and run `node scripts/use-release-signing.js` before `./gradlew assembleRelease`:

```
NW_STORE_FILE=release.keystore
NW_STORE_PASSWORD=...
NW_KEY_ALIAS=novawallet
NW_KEY_PASSWORD=...
```

### Option 3: GitHub Actions

`.github/workflows/android-apk.yml` builds the APK on every push to `main`, runs the type check and tests first, and puts `NovaWallet.apk` on a `latest` pre-release. To sign with your own key, add the repository secrets `ANDROID_KEYSTORE_BASE64` (`base64 -w0 novawallet.keystore`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`.

### While developing

```bash
npx expo start            # then press "a", or open it in a development build
```

Expo Go may not include every native module this app uses, so a development build (`npx expo run:android`) is the reliable way to run it on a phone.

## Try it safely on Devnet first

1. Open the app, create a wallet and set a PIN. It starts on **Devnet**, where coins are free and worthless.
2. On the Wallet tab, press **Airdrop** to get 1 test SOL. (The public faucet is rate-limited. If it refuses, use https://faucet.solana.com with your address.)
3. Send some test SOL to a second wallet (or to a second account: import the same phrase with account number 1 under Advanced).
4. Add the Devnet USDC token (`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`, get some from https://faucet.circle.com) and try a token send.
5. Only switch to Mainnet in Settings once all of that works the way you expect.

## Where the live market data comes from

All free, no sign-up or key needed:

- **DexScreener API** (`api.dexscreener.com/token-pairs/v1/solana/<mint>`, about 300 calls a minute): price, liquidity, volume, price change and buy/sell counts for the token's pools.
- **GeckoTerminal API** (`api.geckoterminal.com`, about 30 calls a minute): candles (OHLCV) for the chart and the recent trades list.
- **Solana itself**, through your RPC's websocket: every transaction on the token's main pool, read as a buy or sell from the trader's own balance changes. This works for any DEX. The public RPC allows a few reads a second, so on very busy tokens some trades are skipped (the list still fills from GeckoTerminal); your own RPC URL in Settings lifts that.
- **Jupiter Tokens API** (`lite-api.jup.ag/tokens/v2`, or `api.jup.ag` with your key): holders, supply, safety checks, links, search and trending.

The app only reads from these; nothing about your wallet is sent to them except the token address you're looking at.

## Swaps and the Jupiter API key

Swaps use Jupiter. Without a key the app uses Jupiter's keyless `lite-api.jup.ag` service, which Jupiter says it's phasing out. Get a free API key at https://developers.jup.ag/portal and paste it in **Settings → Jupiter API key**. The app then uses Jupiter's Swap API V2. The key is kept in secure storage too.

## The public RPC

The default RPC URLs are Solana's public ones. They're rate-limited and the Mainnet one is slow for real use. For Mainnet, get a free RPC URL from a provider like Helius, QuickNode or Alchemy and set it in **Settings → Custom RPC**.

## Limits worth knowing

- Tokens that use a Token-2022 transfer hook aren't supported for sending (the send would fail before anything moves).
- Swaps only on Mainnet.
- No NFTs, staking or dApp connections (no WalletConnect or Mobile Wallet Adapter yet).
- One account per wallet in the app. To use another account from the same phrase, import it with a different account number.

## How it's tested

`npm test` runs offline tests with Node's test runner:

- address derivation checked against the `ed25519-hd-key` library and the SLIP-0010 test vector, for 12 and 24 words and several account numbers;
- phrase and private-key import, including refusing a tampered key;
- amount parsing and formatting, PIN rules, address and QR parsing;
- the real send and swap-check code running against [LiteSVM](https://github.com/LiteSVM/litesvm), a local Solana runtime: SOL sends, the rent minimum for new addresses, SPL Token and Token-2022 sends that open the receiver's token account, refusing a token account for a different token, and refusing a swap transaction that isn't yours;
- market data parsing with saved samples of Jupiter, GeckoTerminal and DexScreener replies: stats, pairs (either side), trades, candles, reading on-chain swaps (SOL, wrapped SOL and USDC), live chart ticks, links (only https is kept), price history order, picking the biggest pool, search order and number formatting. The live APIs themselves are only reached from the app.

## Project layout

```
index.ts                 entry: loads polyfills, then expo-router
src/app/                 screens (expo-router file routes)
  onboarding/            welcome, create, verify, import, PIN
  (tabs)/                wallet, market, activity, settings
  send, receive, swap, scan, backup, add-token, change-pin, token, cleanup
src/lib/                 keys, amounts, PIN, secure vault, Solana, Jupiter, tokens, networks, market data
src/state/               wallet context (lock, sign, settings, live updates), balances, prices
src/components/          UI pieces, PIN pad, lock screen, token picker, price chart
tests/                   offline tests
scripts/                 release signing helper for CI
```
