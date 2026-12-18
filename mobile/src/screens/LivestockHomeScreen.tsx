import React, { useCallback, useState } from 'react';
import { ListCard, ListRow, SectionHead } from '../blocks';
import { RoleHome } from '../components/RoleHome';
import { navigateRoleTarget, TabKey } from '../nav/roleNav';
import { getCachedAnimals, getCachedBatches } from '../sync';
import { loadOpenTasks } from '../taskRows';

type Batch = Awaited<ReturnType<typeof getCachedBatches>>[number];

export function LivestockHomeScreen({ navigation }: any) {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [animals, setAnimals] = useState(0);
  const [sick, setSick] = useState(0);
  const [openTasks, setOpenTasks] = useState(0);
  const [lateTasks, setLateTasks] = useState(0);

  const load = useCallback(async () => {
    setBatches(await getCachedBatches());
    const rows = (await getCachedAnimals()) as { status: string }[];
    setAnimals(rows.length);
    setSick(
      rows.filter((a) => a.status === 'SICK' || a.status === 'QUARANTINE').length
    );
    const tasks = await loadOpenTasks();
    setOpenTasks(tasks.length);
    setLateTasks(tasks.filter((t) => t.status === 'OVERDUE').length);
  }, []);

  const tab = (name: TabKey) => () =>
    navigateRoleTarget(navigation, { kind: 'tab', name });
  const stack = (name: string) => () =>
    navigateRoleTarget(navigation, { kind: 'stack', name });
  const heads = batches.reduce((sum, b) => sum + Number(b.current_count || 0), 0);

  return (
    <RoleHome
      roleKey="livestock"
      subtitle="Effectifs, lots et équipe"
      load={load}
      kpis={[
        {
          label: 'Têtes en lots',
          value: heads,
          hint: `${batches.length} lots actifs`,
          onPress: tab('Batches'),
        },
        {
          label: 'Animaux suivis',
          value: animals,
          hint: 'fiches individuelles',
          onPress: tab('Animals'),
        },
        {
          label: 'Malades',
          value: sick,
          hint: 'ou en quarantaine',
          hintTone: sick > 0 ? 'danger' : 'neutral',
          onPress: tab('Health'),
        },
        {
          label: 'Tâches équipe',
          value: openTasks,
          hint: lateTasks > 0 ? `${lateTasks} en retard` : 'ouvertes',
          hintTone: lateTasks > 0 ? 'danger' : 'neutral',
          onPress: tab('Tasks'),
        },
      ]}
      actions={[
        { label: 'Pesée rapide', icon: 'scale', onPress: stack('Weight') },
        { label: 'Événement de lot', icon: 'list', onPress: tab('Batches') },
        { label: 'Assigner tâche', icon: 'plus', onPress: tab('Tasks') },
        { label: 'Demande d’achat', icon: 'cart', onPress: stack('PurchaseDraft') },
      ]}
    >
      <SectionHead title="Lots actifs" action="Tout voir" onAction={tab('Batches')} />
      <ListCard empty="Aucun lot. Tirez vers le bas pour synchroniser.">
        {batches.slice(0, 5).map((b) => (
          <ListRow
            key={b.id}
            icon={b.species_code === 'POULTRY' ? 'egg' : 'leaf'}
            title={`${b.code} · ${b.name}`}
            subtitle={`${b.current_count} têtes`}
            pill="Actif"
            onPress={tab('Batches')}
          />
        ))}
      </ListCard>
    </RoleHome>
  );
}
