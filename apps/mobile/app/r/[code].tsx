import { useEffect } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useDrafts } from '@/lib/drafts';
import { parseRoomQr } from '@/lib/tickets';
import { useResolveRoom } from '@/lib/use-resolve-room';

/**
 * Deep link from a QR label scanned with the phone's own camera:
 * https://<web>/r/<CODE> → starts a report for that room.
 */
export default function RoomLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { role } = useAuth();
  const { resetReport, setReport } = useDrafts();
  const resolveRoom = useResolveRoom();

  useEffect(() => {
    void (async () => {
      const parsed = code ? parseRoomQr(code) : null;
      if ((role !== 'REPORTER' && role !== 'MANAGER') || !parsed) return router.replace('/');
      resetReport();
      const room = await resolveRoom(parsed);
      if (room) {
        setReport({ room });
        router.replace('/report/capture');
      } else router.replace('/report/scan');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, role]);
  return <Loading />;
}
