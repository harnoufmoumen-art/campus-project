import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { CaptureScreen } from '@/components/capture';
import { useDrafts } from '@/lib/drafts';

/** Step 3: photos (≤ 5), one video (≤ 60 s), optional voice note — all BEFORE media. */
export default function ReportCapture() {
  const { t } = useTranslation();
  const { report, setReport } = useDrafts();
  return (
    <CaptureScreen
      kind="BEFORE"
      media={report.media}
      onChange={(media) => setReport({ media })}
      onDone={() => router.push('/report/details')}
      doneLabel={t('common.next')}
    />
  );
}
