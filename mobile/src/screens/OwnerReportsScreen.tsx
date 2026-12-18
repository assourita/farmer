import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { downloadOwnerReportPdf, fetchOwnerReports } from '../api';
import { Banner, ListCard, ListRow, SectionHead } from '../blocks';
import { FormPage, frDay, InfoCard } from '../form';
import { sharePdfBase64 } from '../sharePdf';
import { colors } from '../theme';
import { PrimaryButton } from '../ui';

const period = (r: any) => `Du ${frDay(r.period_start)} au ${frDay(r.period_end)}`;

/** Rapports envoyés par le gérant au propriétaire. */
export function OwnerReportsScreen({ navigation }: any) {
  const [rows, setRows] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    setBusy(true);
    try {
      setRows(await fetchOwnerReports());
    } catch (e: any) {
      Alert.alert('Rapports indisponibles', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  return (
    <FormPage busy={busy} onRefresh={refresh}>
      {!online && (
        <Banner icon="wifiOff" tone="warn" text="Les rapports demandent du réseau." />
      )}
      <ListCard empty={busy ? 'Chargement…' : 'Aucun rapport envoyé.'}>
        {rows.map((r) => (
          <ListRow
            key={r.id}
            icon="file"
            tone={r.status === 'SUBMITTED' ? 'ok' : 'neutral'}
            title={r.title}
            subtitle={[period(r), r.author_label].filter(Boolean).join(' · ')}
            pill={r.status === 'SUBMITTED' ? 'Envoyé' : 'Brouillon'}
            onPress={() => navigation.navigate('OwnerReportDetail', { report: r })}
          />
        ))}
      </ListCard>
    </FormPage>
  );
}

export function OwnerReportDetailScreen({ route }: any) {
  const r = route.params.report;
  const [busy, setBusy] = useState(false);

  const share = async () => {
    setBusy(true);
    try {
      const { filename, base64 } = await downloadOwnerReportPdf(r.id);
      await sharePdfBase64({ base64, filename, dialogTitle: r.title || filename });
    } catch (e: any) {
      Alert.alert('PDF indisponible', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const block = (title: string, text?: string) =>
    !!text && (
      <>
        <SectionHead title={title} />
        <View style={styles.card}>
          <Text style={styles.text}>{text}</Text>
        </View>
      </>
    );

  return (
    <FormPage
      footer={
        // Le serveur ne produit le PDF que pour un rapport envoyé.
        r.status === 'SUBMITTED' ? (
          <PrimaryButton label="Partager le PDF" onPress={share} busy={busy} />
        ) : null
      }
    >
      <InfoCard
        rows={[
          ['Rapport', r.title],
          ['Période', `${frDay(r.period_start)} au ${frDay(r.period_end)}`],
          ['Par', r.author_label],
        ]}
      />
      {block('Difficultés', r.difficulties)}
      {block('Recommandations', r.recommendations)}
      {block('Remarques', r.notes)}
      {!r.difficulties && !r.recommendations && !r.notes && (
        <Banner
          icon="file"
          tone="info"
          text="Pas de commentaire. Les chiffres sont dans le PDF."
        />
      )}
    </FormPage>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: 14,
  },
  text: { color: colors.ink, fontSize: 14, lineHeight: 21 },
});
