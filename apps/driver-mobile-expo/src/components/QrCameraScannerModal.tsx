import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { MOBILE_OPTICAL_GLASS } from '../theme/glassTokens.ts';
import { OpticalGlassButton, OpticalGlassCard, OpticalGlassInput } from './OpticalGlass.tsx';

export interface QrCameraScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onDetectedQr: (qrPayload: string) => void;
}

export function QrCameraScannerModal({
  visible,
  onClose,
  onDetectedQr,
}: QrCameraScannerModalProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const [manualInput, setManualInput] = useState('');
  const [locked, setLocked] = useState(false);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <OpticalGlassCard activeBorder style={styles.card}>
          <Text style={styles.title}>Validar Pase QR EDENQR1</Text>

          {permission?.granted ? (
            <View style={styles.cameraFrame}>
              <CameraView
                style={StyleSheet.absoluteFill}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => {
                  if (locked || !data) return;
                  setLocked(true);
                  onDetectedQr(data);
                  setTimeout(() => setLocked(false), 1800);
                }}
              />
            </View>
          ) : (
            <OpticalGlassButton
              label="Permitir Cámara QR"
              variant="primary"
              onPress={() => {
                void requestPermission();
              }}
            />
          )}

          <OpticalGlassInput
            placeholder="O pegar EDENQR1..."
            value={manualInput}
            onChangeText={setManualInput}
            autoCapitalize="none"
            autoCorrect={false}
          />

          <View style={styles.row}>
            <View style={styles.flex}>
              <OpticalGlassButton
                label="Validar"
                variant="primary"
                onPress={() => {
                  if (manualInput.trim()) {
                    onDetectedQr(manualInput.trim());
                    setManualInput('');
                  }
                }}
              />
            </View>
            <View style={styles.flex}>
              <OpticalGlassButton label="Cerrar" onPress={onClose} />
            </View>
          </View>
        </OpticalGlassCard>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 8, 16, 0.24)',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
  },
  title: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 16,
  },
  cameraFrame: {
    height: 210,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: MOBILE_OPTICAL_GLASS.activeCyanBorder,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  flex: {
    flex: 1,
  },
});
