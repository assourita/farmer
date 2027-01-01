import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { fetchFlocks, Flock, FlockBuilding } from '../api';
import { KpiGrid, ListCard } from '../blocks';
import { GrowBar } from '../motion';
import { getCachedBatches, getCachedBuildings } from '../sync';
import { colors } from '../theme';
import { GhostButton, PrimaryButton } from '../ui';

type Data = { heads: number; deaths: number | null; buildings: FlockBuilding[]; unplaced: Flock[] };

/** Sans réseau : lots et bâtiments du téléphone, sans la ponte ni les morts. */
async function fromCache(): Promise<Data> {
  const [lots, houses] = await Promise.all([getCachedBatches('POULTRY'), getCachedBuildings()]);
  const names = new Map(houses.map((h) => [h.id, h.name]));
  lots.forEach((b) => b.building && names.set(b.building, b.building_name || ''));
  const flock = (b: (typeof lots)[number]): Flock => ({
    id: b.id,
    code: b.code,
    name: b.name,
    age_weeks: null,
    current_count: b.current_count,
    deaths: 0,
    eggs_today: 0,
    collected_today: false,
    lay_rate_pct: null,
  });
  const sum = (rows: Flock[]) => rows.reduce((n, r) => n + Number(r.current_count || 0), 0);
  return {
    heads: sum(lots.map(flock)),
    deaths: null,
    buildings: [...names].map(([id, name]) => {
      const batches = lots.filter((b) => b.building === id).map(flock);
      return { id, name, capacity: null, heads: sum(batches), batches };
    }),
    unplaced: lots.filter((b) => !b.building).map(flock),
  };
}

/** Les poules par bâtiment et par lot, avec leur ponte. Jamais une poule seule. */
export function FlocksView({
  days,
  kpis,
  onCollect,
  onOpen,
}: {
  days: string;
  /** Affiche l'effectif et les morts au-dessus des bâtiments. */
  kpis?: boolean;
  onCollect?: (id: string) => void;
  onOpen?: (flock: Flock, building?: string) => void;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [live, setLive] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      let fresh = false;
      void fromCache().then((d) => alive && !fresh && setData((prev) => prev || d));
      void fetchFlocks(days)
        .catch(() => null)
        .then((d) => {
          if (!alive) return;
          setLive(!!d);
          if (!d) return;
          fresh = true;
          setData(d);
        });
      return () => {
        alive = false;
      };
    }, [days])
  );

  if (!data) return null;
  const nb = (n: number) => Number(n || 0).toLocaleString('fr-FR');
  const lots = data.buildings.reduce((n, b) => n + b.batches.length, data.unplaced.length);

  const flock = (f: Flock, building?: string) => (
    <View key={f.id} style={styles.flock}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Text style={styles.code}>{f.code}</Text>
          <Text style={styles.sub}>
            {[f.name !== f.code && f.name, f.age_weeks != null && `${f.age_weeks} semaines`].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <View style={styles.headsBox}>
          <Text style={styles.heads}>{nb(f.current_count)}</Text>
          <Text style={styles.sub}>poules</Text>
        </View>
      </View>
      {live && (
        <View style={styles.row}>
          {(
            [
              ['Ponte', f.lay_rate_pct != null ? `${Math.round(f.lay_rate_pct)} %` : '—', f.lay_rate_pct != null && f.lay_rate_pct < 70],
              ['Aujourd’hui', f.collected_today ? `${nb(f.eggs_today)} œufs` : 'à saisir', false],
              ['Morts', nb(f.deaths), f.deaths > 0],
            ] as [string, string, boolean][]
          ).map(([label, value, bad]) => (
            <View key={label} style={styles.flex}>
              <Text style={styles.sub}>{label}</Text>
              <Text style={[styles.stat, bad && { color: colors.danger }]}>{value}</Text>
            </View>
          ))}
        </View>
      )}
      {(onCollect || onOpen) && (
        <View style={styles.row}>
          {!!onCollect && (
            <View style={styles.flex}>
              <PrimaryButton label="Collecte" onPress={() => onCollect(f.id)} />
            </View>
          )}
          {!!onOpen && (
            <View style={styles.flex}>
              <GhostButton label="Morts, ventes" onPress={() => onOpen(f, building)} />
            </View>
          )}
        </View>
      )}
    </View>
  );

  return (
    <>
      {kpis && (
        <KpiGrid
          items={[
            { label: 'Poules', value: nb(data.heads), hint: `${lots} lot${lots > 1 ? 's' : ''}` },
            {
              label: 'Morts',
              value: live && data.deaths != null ? nb(data.deaths) : '—',
              hint: `sur ${days} jours`,
              hintTone: live && data.deaths ? 'danger' : 'neutral',
            },
          ]}
        />
      )}
      {data.buildings.map((b) => (
        <View key={b.id} style={styles.house}>
          <View style={styles.row}>
            <Text style={[styles.title, styles.flex]}>{b.name}</Text>
            <Text style={styles.sub}>
              {nb(b.heads)}
              {b.capacity ? ` / ${nb(b.capacity)} places` : ' poules'}
            </Text>
          </View>
          {!!b.capacity && (
            <View style={styles.track}>
              <GrowBar
                style={[
                  styles.fill,
                  { width: `${Math.min(100, Math.round((b.heads / b.capacity) * 100))}%` },
                  b.heads > b.capacity && { backgroundColor: colors.danger },
                ]}
              />
            </View>
          )}
          {b.batches.map((f) => flock(f, b.name))}
          {!b.batches.length && <Text style={styles.sub}>Bâtiment vide.</Text>}
        </View>
      ))}
      {data.unplaced.length > 0 && (
        <View style={styles.house}>
          <Text style={styles.title}>Sans bâtiment</Text>
          {data.unplaced.map((f) => flock(f))}
        </View>
      )}
      {!data.buildings.length && !data.unplaced.length && (
        <ListCard empty="Aucun lot de poules pour l’instant." />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  house: { backgroundColor: colors.surface, borderRadius: 20, padding: 16, gap: 12 },
  title: { fontSize: 17, fontWeight: '800', color: colors.ink },
  flock: { backgroundColor: colors.mist, borderRadius: 16, padding: 14, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1, minWidth: 0 },
  code: { fontSize: 15, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 12.5, color: colors.muted },
  headsBox: { alignItems: 'flex-end' },
  heads: { fontSize: 24, fontWeight: '800', color: colors.ink, letterSpacing: -0.6 },
  stat: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: 1 },
  track: { height: 7, borderRadius: 7, backgroundColor: colors.track, overflow: 'hidden' },
  fill: { height: 7, borderRadius: 7, backgroundColor: colors.accent },
});
