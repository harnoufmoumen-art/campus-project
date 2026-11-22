import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { CaptureScreen } from '@/components/capture';
import { useDrafts } from '@/lib/drafts';

/** Full-screen AFTER capture for the resolution (time + GPS stamped). */
export default function TaskCapture() {
  const { t } = useTranslation();
  const { resolve, setResolve } = useDrafts();
  return (
    <CaptureScreen kind="AFTER" media={resolve.media} onChange={(media) => setResolve({ media })} onDone={() => router.back()} doneLabel={t('common.done')} allowVoice={false} />
  );
}
