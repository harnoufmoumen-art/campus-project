import { useMemo } from 'react';
import { FlatList, Platform, View } from 'react-native';
import Constants from 'expo-constants';
import MapView, { Callout, Marker } from 'react-native-maps';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { BuildingDto, TicketListItem } from '@campus/api-client';
import { Button, Card, Empty, Loading, Row, Text, isolate } from '@/components/ui';
import { api } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useBuildings } from '@/lib/locations';
import { openInMaps } from '@/lib/maps';
import { sortTasks } from '@/lib/tickets';
import { useTheme } from '@/lib/theme';

const HAS_MAP = Platform.OS !== 'android' || !!Constants.expoConfig?.android?.config?.googleMaps?.apiKey;

/**
 * Map / Locations: buildings that have open tasks, as map markers (when the building has
 * coordinates) and as a list. "Open in Maps" hands off to Apple/Google Maps for navigation.
 */
export default function TasksMap() {
  const { t } = useTranslation();
  const f = useFormat();
  const { colors } = useTheme();
  const buildings = useBuildings();
  const tasks = useQuery({ queryKey: ['tickets', 'assigned'], queryFn: () => api.tickets.assigned({ pageSize: 200 }) });

  const groups = useMemo(() => {
    const open = (tasks.data?.items ?? []).filter((x) => x.status !== 'RESOLVED');
    const by = new Map<string, TicketListItem[]>();
    for (const tk of open) if (tk.buildingId) by.set(tk.buildingId, [...(by.get(tk.buildingId) ?? []), tk]);
    return [...by.entries()]
      .map(([id, list]) => ({ building: buildings.data?.find((b) => b.id === id), tasks: sortTasks(list) }))
      .filter((g): g is { building: BuildingDto; tasks: TicketListItem[] } => !!g.building);
  }, [tasks.data, buildings.data]);

  const withCoords = groups.filter((g) => g.building.lat != null && g.building.lng != null);
  const region = withCoords.length
    ? {
        latitude: withCoords.reduce((s, g) => s + g.building.lat!, 0) / withCoords.length,
        longitude: withCoords.reduce((s, g) => s + g.building.lng!, 0) / withCoords.length,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      }
    : undefined;

  if (tasks.isLoading || buildings.isLoading) return <Loading />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Android's Google Maps SDK crashes the app without an API key: show the list only. */}
      {region && HAS_MAP ? (
        <MapView style={{ height: 280 }} initialRegion={region} showsUserLocation>
          {withCoords.map((g) => (
            <Marker key={g.building.id} coordinate={{ latitude: g.building.lat!, longitude: g.building.lng! }} pinColor={g.tasks.some((x) => x.severity === 'CRITICAL') ? 'red' : 'orange'}>
              <Callout onPress={() => router.push({ pathname: '/task/[id]', params: { id: g.tasks[0].id } })}>
                <Text weight="bold">{f.tr(g.building.name)}</Text>
                <Text size={13}>{t('map.openTasks', { count: f.num(g.tasks.length) as unknown as number })}</Text>
              </Callout>
            </Marker>
          ))}
        </MapView>
      ) : null}
      <FlatList
        contentContainerStyle={{ padding: 16, gap: 10 }}
        data={groups}
        keyExtractor={(g) => g.building.id}
        ListHeaderComponent={<Text weight="bold" size={18}>{t('map.list')}</Text>}
        ListEmptyComponent={<Empty text={t('tasks.empty')} icon="map-outline" />}
        renderItem={({ item: g }) => (
          <Card style={{ gap: 10 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text weight="bold">{isolate(f.tr(g.building.name))}</Text>
                <Text muted size={13}>
                  {t('map.openTasks', { count: f.num(g.tasks.length) as unknown as number })}
                </Text>
              </View>
              <Button
                title={t('map.openInMaps')}
                variant="secondary"
                icon="navigate"
                onPress={() => void openInMaps({ lat: g.building.lat, lng: g.building.lng, label: f.tr(g.building.name), noCoordsMessage: t('map.noCoordinates') })}
              />
            </Row>
            {g.tasks.slice(0, 3).map((tk) => (
              <Text key={tk.id} color={colors.primary} onPress={() => router.push({ pathname: '/task/[id]', params: { id: tk.id } })} numberOfLines={1}>
                #{f.ref(tk.number)} · {isolate(tk.title)}
              </Text>
            ))}
          </Card>
        )}
      />
    </View>
  );
}
