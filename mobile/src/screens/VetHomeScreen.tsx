import React, { useCallback, useState } from 'react';
import { fetchHealthReminders, fetchPendingHealthRecords } from '../api';
import { ListCard, ListRow, SectionHead } from '../blocks';
import { RoleHome } from '../components/RoleHome';
import { navigateRoleTarget, TabKey } from '../nav/roleNav';
import { getCachedAnimals } from '../sync';
import { loadOpenTasks, TaskList, TaskRow } from '../taskRows';

export function VetHomeScreen({ navigation }: any) {
  const [toValidate, setToValidate] = useState<any[] | null>(null);
  const [reminders, setReminders] = useState<any[] | null>(null);
  const [sick, setSick] = useState(0);
  const [tasks, setTasks] = useState<TaskRow[]>([]);

  const load = useCallback(async (online: boolean) => {
    const animals = (await getCachedAnimals()) as { status: string }[];
    setSick(
      animals.filter((a) => a.status === 'SICK' || a.status === 'QUARANTINE')
        .length
    );
    setTasks(await loadOpenTasks());
    if (!online) return;
    const [pending, due] = await Promise.all([
      fetchPendingHealthRecords().catch(() => null),
      fetchHealthReminders(7).catch(() => null),
    ]);
    setToValidate(pending);
    setReminders(due);
  }, []);

  const tab = (name: TabKey) => () =>
    navigateRoleTarget(navigation, { kind: 'tab', name });

  const health = (view: string) => () =>
    navigation.navigate('Main', { screen: 'Health', params: { view } });

  return (
    <RoleHome
      roleKey="vet"
      subtitle="Actes du jour, validations et rappels"
      load={load}
      kpis={[
        {
          label: 'À valider',
          value: toValidate?.length ?? '—',
          hint: 'signalements',
          hintTone: toValidate?.length ? 'danger' : 'neutral',
          onPress: tab('Health'),
        },
        {
          label: 'Rappels 7 j',
          value: reminders?.length ?? '—',
          hint: 'soins et vaccins',
          onPress: health('reminders'),
        },
        {
          label: 'Malades',
          value: sick,
          hint: 'ou en quarantaine',
          hintTone: sick > 0 ? 'danger' : 'neutral',
          onPress: tab('Animals'),
        },
        {
          label: 'Tâches',
          value: tasks.length,
          hint: 'ouvertes',
          onPress: tab('Tasks'),
        },
      ]}
      actions={[
        {
          label: 'Nouvel acte',
          icon: 'plus',
          onPress: () => navigation.navigate('HealthForm'),
        },
        {
          label: 'Valider',
          hint: toValidate?.length ? `${toValidate.length} en attente` : undefined,
          icon: 'check',
          onPress: health('pending'),
        },
        { label: 'Rappels', icon: 'whatsapp', onPress: health('reminders') },
        {
          label: 'Besoin médical',
          icon: 'box',
          onPress: () =>
            navigateRoleTarget(navigation, {
              kind: 'stack',
              name: 'PurchaseDraft',
            }),
        },
      ]}
    >
      {!!toValidate?.length && (
        <>
          <SectionHead
            title="À valider en priorité"
            action="Tout voir"
            onAction={tab('Health')}
          />
          <ListCard>
            {toValidate.slice(0, 4).map((r) => (
              <ListRow
                key={r.id}
                icon="heart"
                tone="warn"
                title={r.diagnosis || r.symptoms || r.observations || 'Signalement'}
                subtitle={r.batch_label || r.animal_label || r.recorded_at}
                pill="Attente"
                onPress={() => navigation.navigate('HealthReview', { record: r })}
              />
            ))}
          </ListCard>
        </>
      )}
      <SectionHead
        title="Tâches sanitaires"
        action="Tout voir"
        onAction={tab('Tasks')}
      />
      <TaskList
        tasks={tasks.slice(0, 5)}
        empty="Aucune tâche ouverte."
        onPress={(task) => navigation.navigate('TaskDetail', { task })}
      />
    </RoleHome>
  );
}
