import { useMemo, useState } from 'react';
import { SectionList, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { normalizeArabic } from '@campus/i18n';
import type { RoomDto } from '@campus/api-client';
import { Card, DirIcon, Empty, ErrorView, Input, Loading, Row, Text, isolate } from '@/components/ui';
import { useDrafts } from '@/lib/drafts';
import { useFormat } from '@/lib/format';
import { roomFromCache, useBuildings, useCampuses, useFloors, useRooms } from '@/lib/locations';
import { useTheme } from '@/lib/theme';
import { useResolveRoom } from '@/lib/use-resolve-room';

/** Manual location picker: rooms grouped by building, Arabic-normalized search, works offline. */
export default function ChooseLocation() {
  const { t } = useTranslation();
  const f = useFormat();
  const { colors } = useTheme();
  const { setReport } = useDrafts();
  const rooms = useRooms();
  const floors = useFloors();
  const buildings = useBuildings();
  const campuses = useCampuses();
  const resolveRoom = useResolveRoom();
  const [q, setQ] = useState('');

  const sections = useMemo(() => {
    const nq = normalizeArabic(q);
    const match = (r: RoomDto) => {
      if (!nq) return true;
      const b = buildings.data?.find((x) => x.id === r.buildingId);
      const hay = normalizeArabic([r.code, ...Object.values(r.name), ...(b ? Object.values(b.name) : [])].join(' '));
      return hay.includes(nq);
    };
    return (buildings.data ?? [])
      .map((b) => ({ title: f.tr(b.name), data: (rooms.data ?? []).filter((r) => r.buildingId === b.id && match(r)).sort((a, z) => a.code.localeCompare(z.code)) }))
      .filter((s) => s.data.length);
  }, [q, rooms.data, buildings.data, f]);

  const pick = async (r: RoomDto) => {
    const full = (await resolveRoom(r.qrCode)) ?? roomFromCache(r, floors.data, buildings.data, campuses.data);
    if (!full) return;
    setReport({ room: full });
    router.replace('/report/capture');
  };

  if (rooms.isLoading || buildings.isLoading) return <Loading />;
  if (rooms.isError && !rooms.data) return <ErrorView error={rooms.error} onRetry={() => rooms.refetch()} />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ padding: 16, paddingBottom: 8 }}>
        <Input value={q} onChangeText={setQ} placeholder={t('report.searchRoom')} auto autoCorrect={false} clearButtonMode="while-editing" />
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: 16, gap: 8 }}
        stickySectionHeadersEnabled
        ListEmptyComponent={<Empty text={t('common.empty')} />}
        renderSectionHeader={({ section }) => (
          <View style={{ backgroundColor: colors.background, paddingVertical: 6 }}>
            <Text weight="bold" muted>
              {isolate(section.title)}
            </Text>
          </View>
        )}
        renderItem={({ item }) => (
          <Card onPress={() => void pick(item)} style={{ paddingVertical: 12, marginBottom: 8 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              {/* "القاعة B204": code and name isolated so they never swap */}
              <Text weight="medium" style={{ flex: 1 }}>
                {isolate(item.code)} · {isolate(f.tr(item.name))}
              </Text>
              <DirIcon name="chevron-forward" size={20} color={colors.muted} />
            </Row>
          </Card>
        )}
      />
    </View>
  );
}
