import { useEffect, useState } from 'react';
import { useWallet } from './WalletContext';
import { fetchPrices, Price } from '../lib/prices';

/** USD prices for the given mints. Empty off mainnet, where test coins have no value. */
export function usePrices(mints: string[]): Map<string, Price> {
  const { network, jupiterKey, refreshTick } = useWallet();
  const [prices, setPrices] = useState<Map<string, Price>>(new Map());
  const key = mints.join(',');
  useEffect(() => {
    if (!network.isMainnet || mints.length === 0) {
      setPrices(new Map());
      return;
    }
    let live = true;
    fetchPrices(mints, jupiterKey).then((p) => live && setPrices(p));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, network.isMainnet, jupiterKey, refreshTick]);
  return prices;
}
