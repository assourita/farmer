import React, { useCallback, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  fetchHealthCalendar,
  fetchInvoices,
  fetchPendingHealthRecords,
} from '../api';
import {
  Banner,
  formatFcfa,
  ListCard,
  ListRow,
  SectionHead,
  Segmented,
  Tone,
} from '../blocks';
import { IconName } from '../components/Icon';
import { FormPage, frDay, isoDay } from '../form';
import { getCachedInventoryItems, isLowStock } from '../sync';
import { loadOpenTasks, taskSubtitle } from '../taskRows';

type Kind = 'health' | 'stock' | 'task' | 'finance';
type AlertRow = {
  key: string;
  kind: Kind;
  urgent: boolean;
  icon: IconName;
  title: string;
  subtitle: string;
  open: () => void;
};

const KIND_LABEL: Record<Kind, string> = {
  health: 'Santé',
  stock: 'Stock',
  task: 'Tâche',
  finance: 'Dette',
};

/** Alertes du gérant : santé, stocks, tâches en retard, factures échues. */
export function AlertsScreen({ navigation }: any) {
  const [rows, setRows] = useState<AlertRow[]>([]);
  const [filter, setFilter] = useState<'all' | Kind>('all');
  const [online, setOnline] = useState(true);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const net = await NetInfo.fetch();
        setOnline(!!net.isConnected);
        const main = (screen: string, params?: object) => () =>
          navigation.navigate('Main', { screen, params }, { pop: true });
        const found: AlertRow[] = [];

        for (const i of (await getCachedInventoryItems()).filter(isLowStock)) {
          found.push({
            key: `s${i.id}`,
            kind: 'stock',
            urgent: Number(i.quantity_on_hand) <= 0,
            icon: 'box',
            title: i.name,
            subtitle: `${Number(i.quantity_on_hand)} ${i.unit} · seuil ${Number(i.alert_threshold)}`,
            open: () => navigation.navigate('StockItem', { item: i }),
          });
        }
        for (const t of (await loadOpenTasks()).filter((x) => x.status === 'OVERDUE')) {
          found.push({
            key: `t${t.id}`,
            kind: 'task',
            urgent: false,
            icon: 'list',
            title: t.title,
            subtitle: `En retard · ${taskSubtitle(t)}`,
            open: () => navigation.navigate('TaskDetail', { task: t }),
          });
        }
        if (net.isConnected) {
          const [pending, calendar, invoices] = await Promise.all([
            fetchPendingHealthRecords().catch(() => []),
            fetchHealthCalendar(isoDay(-30), isoDay(7)).catch(() => null),
            fetchInvoices('SUPPLIER').catch(() => []),
          ]);
          for (const r of pending) {
            found.push({
              key: `h${r.id}`,
              kind: 'health',
              urgent: true,
              icon: 'heart',
              title: r.diagnosis || r.symptoms || 'Signalement',
              subtitle: `${r.batch_label || r.animal_label || ''} · à valider`,
              open: main('Health', { view: 'pending' }),
            });
          }
          (calendar?.results || []).forEach((r: any, i: number) => {
            found.push({
              key: `c${i}`,
              kind: 'health',
              urgent: !!r.overdue || r.due_date < isoDay(),
              icon: 'cal',
              title: r.label || 'Rappel sanitaire',
              subtitle: `${r.batch_label || r.animal_label || ''} · ${frDay(r.due_date)}`,
              open: main('Health', { view: 'reminders' }),
            });
          });
          for (const i of invoices) {
            const due = String(i.due_at || i.due_date || '').slice(0, 10);
            const unpaid =
              !['PAID', 'CANCELLED', 'DRAFT'].includes(i.status) &&
              Number(i.balance_due_xof || 0) > 0;
            if (!unpaid || !due || due > isoDay(7)) continue;
            found.push({
              key: `f${i.id}`,
              kind: 'finance',
              urgent: due < isoDay(),
              icon: 'file',
              title: `${i.number} · ${i.partner_name || 'Fournisseur'}`,
              subtitle: `Échéance ${frDay(due)} · ${formatFcfa(i.balance_due_xof)} FCFA`,
              open: main('Approve', { mode: 'ff' }),
            });
          }
        }
        setRows(found);
      })();
    }, [navigation])
  );

  const shown = rows.filter((r) => filter === 'all' || r.kind === filter);
  const section = (title: string, list: AlertRow[], tone: Tone) =>
    list.length > 0 && (
      <>
        <SectionHead title={title} />
        <ListCard>
          {list.map((r) => (
            <ListRow
              key={r.key}
              icon={r.icon}
              tone={tone}
              title={r.title}
              subtitle={r.subtitle}
              pill={KIND_LABEL[r.kind]}
              onPress={r.open}
            />
          ))}
        </ListCard>
      </>
    );

  return (
    <FormPage>
      <Segmented
        options={[
          { key: 'all', label: `Toutes${rows.length ? ` (${rows.length})` : ''}` },
          { key: 'health', label: 'Santé' },
          { key: 'stock', label: 'Stocks' },
          { key: 'task', label: 'Tâches' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {!online && (
        <Banner
          icon="wifiOff"
          tone="warn"
          text="Hors ligne : seules les alertes de stock et de tâches sont affichées."
        />
      )}
      {section('Urgent', shown.filter((r) => r.urgent), 'danger')}
      {section('À surveiller', shown.filter((r) => !r.urgent), 'warn')}
      {shown.length === 0 && <ListCard empty="Aucune alerte." />}
    </FormPage>
  );
}
