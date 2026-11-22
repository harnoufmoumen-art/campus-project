import { useRef, useState } from 'react';
import { View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PermissionGate } from '@/components/capture';
import { Button, IconButton, Text } from '@/components/ui';
import { useDrafts } from '@/lib/drafts';
import { parseRoomQr } from '@/lib/tickets';
import { useResolveRoom } from '@/lib/use-resolve-room';

/** Full-screen QR scanner. A valid room label auto-advances to the camera (no extra tap). */
export default function Scan() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [perm, request] = useCameraPermissions();
  const { setReport } = useDrafts();
  const resolveRoom = useResolveRoom();
  const [message, setMessage] = useState<string | null>(null);
  const busy = useRef(false);
  const lastBad = useRef<string | null>(null);

  const onScan = async (data: string) => {
    if (busy.current || data === lastBad.current) return;
    busy.current = true;
    try {
      const code = parseRoomQr(data);
      if (!code) {
        lastBad.current = data;
        setMessage(t('report.invalidQr'));
        return;
      }
      const room = await resolveRoom(code);
      if (!room) {
        lastBad.current = data;
        setMessage(t('report.roomNotFound'));
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setReport({ room });
      router.replace('/report/capture');
    } finally {
      busy.current = false;
    }
  };

  if (!perm) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!perm.granted) return <PermissionGate onRequest={() => void request()} canAskAgain={perm.canAskAgain} />;

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => void onScan(data)} />
      {/* Viewfinder */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 240, height: 240, borderRadius: 24, borderWidth: 4, borderColor: '#fff' }} />
      </View>
      <View style={{ position: 'absolute', top: insets.top + 4, start: 8 }}>
        <IconButton icon="close" label={t('common.close')} color="#fff" size={30} onPress={() => router.back()} />
      </View>
      <View style={{ position: 'absolute', top: insets.top + 64, start: 24, end: 24, gap: 6 }}>
        <Text color="#fff" weight="bold" size={22} style={{ textAlign: 'center' }}>
          {t('report.scanTitle')}
        </Text>
        <Text color="#ddd" style={{ textAlign: 'center' }}>
          {message ?? t('report.scanHint')}
        </Text>
      </View>
      <View style={{ position: 'absolute', bottom: insets.bottom + 24, start: 16, end: 16 }}>
        <Button title={t('report.manual')} icon="list" variant="secondary" large onPress={() => router.replace('/report/location')} />
      </View>
    </View>
  );
}
