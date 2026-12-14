import { Redirect } from 'expo-router';
import { useWallet } from '../state/WalletContext';

export default function Index() {
  const { status } = useWallet();
  return <Redirect href={status === 'empty' ? '/onboarding' : '/wallet'} />;
}
