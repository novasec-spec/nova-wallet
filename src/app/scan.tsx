import React, { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Banner, Body, Button, Screen } from '../components/ui';
import { parseScannedText } from '../lib/solana';
import { scanResult } from '../state/stores';

export default function Scan() {
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  if (!permission) return <Screen>{null}</Screen>;
  if (!permission.granted) {
    return (
      <Screen>
        <Body>The camera is only used to read QR codes with wallet addresses. Nothing is recorded.</Body>
        <Button title="Allow camera" icon="camera" onPress={requestPermission} />
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (handled.current) return;
          const parsed = parseScannedText(data);
          if (!parsed) {
            setError("That QR code isn't a Solana address.");
            return;
          }
          handled.current = true;
          scanResult.value = parsed;
          router.back();
        }}
      />
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: 40 }}>
        {error ? <Banner kind="warn">{error}</Banner> : <Banner kind="info">Point the camera at a Solana address QR code.</Banner>}
      </View>
    </View>
  );
}
