import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { WalletProvider, useWallet } from '../state/WalletContext';
import { LockScreen } from '../components/LockScreen';
import { colors, glass } from '../components/theme';
import { IntroSplash, SplashOrb } from '../components/IntroSplash';

// Keep the native splash up until the wallet has loaded, then cross-fade into the app.
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 250, fade: true });

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <WalletProvider>
        <StatusBar style="light" />
        <Navigation />
        <Intro />
      </WalletProvider>
    </SafeAreaProvider>
  );
}

const header = {
  headerStyle: { backgroundColor: glass.bgTop },
  headerTintColor: colors.text,
  headerTitleStyle: { fontWeight: '700' as const },
  contentStyle: { backgroundColor: glass.bgTop },
  headerShadowVisible: false,
  // The same smooth slide on Android as on iPhone, with swipe back.
  animation: 'ios_from_right' as const,
  gestureEnabled: true,
};

function Intro() {
  const { status } = useWallet();
  const ready = status !== 'loading';
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  return <IntroSplash ready={ready} />;
}

function Navigation() {
  const { status } = useWallet();
  if (status === 'loading') {
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0B0E14', alignItems: 'center', justifyContent: 'center' }]}>
        <SplashOrb size={220} />
      </View>
    );
  }
  const hasWallet = status !== 'empty';
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack screenOptions={header}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Protected guard={!hasWallet}>
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={hasWallet}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="send" options={{ title: 'Send' }} />
          <Stack.Screen name="receive" options={{ title: 'Receive' }} />
          <Stack.Screen name="swap" options={{ title: 'Swap' }} />
          <Stack.Screen name="scan" options={{ title: 'Scan QR code' }} />
          <Stack.Screen name="backup" options={{ title: 'Recovery phrase' }} />
          <Stack.Screen name="add-token" options={{ title: 'Add a token' }} />
          <Stack.Screen name="change-pin" options={{ title: 'Change PIN' }} />
          <Stack.Screen name="token" options={{ title: 'Token' }} />
          <Stack.Screen name="contacts" options={{ title: 'Address book' }} />
          <Stack.Screen name="cleanup" options={{ title: 'Get SOL back' }} />
        </Stack.Protected>
      </Stack>
      {status === 'locked' && <LockScreen />}
    </View>
  );
}
