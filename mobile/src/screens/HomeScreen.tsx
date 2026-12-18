import React, { useCallback, useState } from 'react';
import { SectionHead } from '../blocks';
import { RoleHome } from '../components/RoleHome';
import { getDb, getMeta } from '../db';
import { loadOpenTasks, TaskList, TaskRow } from '../taskRows';

/** Saisies du téléphone pas encore reçues par le serveur, par type. */
async function countWaiting(types: string[]) {
  const db = await getDb();
  const farmId = (await getMeta('farm_id')) || '';
  const row = await db.getFirstAsync<{ c: number }>(
    `SELECT COUNT(*) AS c FROM sync_outbox
     WHERE farm_id = ? AND status != 'SYNCED'
       AND operation_type IN (${types.map(() => '?').join(',')})`,
    [farmId, ...types]
  );
  return row?.c ?? 0;
}

/** Accueil employé : gros boutons, tout fonctionne sans réseau. */
export function HomeScreen({ navigation }: any) {
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [eggs, setEggs] = useState(0);
  const [reports, setReports] = useState(0);
  const [needs, setNeeds] = useState(0);

  const load = useCallback(async () => {
    setTasks(await loadOpenTasks());
    setEggs(await countWaiting(['CREATE_EGG_COLLECTION']));
    setReports(
      await countWaiting(['CREATE_ANIMAL_OBSERVATION', 'CREATE_HEALTH_RECORD'])
    );
    setNeeds(await countWaiting(['CREATE_PURCHASE_REQUEST_DRAFT']));
  }, []);

  const late = tasks.filter((t) => t.status === 'OVERDUE').length;

  return (
    <RoleHome
      roleKey="employee"
      subtitle="Vos tâches et collectes du jour"
      load={load}
      kpis={[
        {
          label: 'À faire',
          value: tasks.length,
          hint: late > 0 ? `${late} en retard` : 'tâches',
          hintTone: late > 0 ? 'danger' : 'neutral',
        },
        { label: 'Collectes d’œufs', value: eggs, hint: 'à envoyer' },
        { label: 'Signalements', value: reports, hint: 'à envoyer' },
        { label: 'Besoins matériel', value: needs, hint: 'à envoyer' },
      ]}
      actions={[
        {
          label: 'Collecte œufs',
          icon: 'egg',
          onPress: () => navigation.navigate('Eggs'),
        },
        {
          label: 'Mes tâches',
          icon: 'list',
          onPress: () => navigation.navigate('Tasks'),
        },
        {
          label: 'Signaler',
          icon: 'heart',
          onPress: () => navigation.navigate('Health'),
        },
        {
          label: 'Besoin matériel',
          icon: 'box',
          onPress: () => navigation.navigate('PurchaseDraft'),
        },
      ]}
    >
      <SectionHead
        title="Mes tâches du jour"
        action="Tout voir"
        onAction={() => navigation.navigate('Tasks')}
      />
      <TaskList
        tasks={tasks.slice(0, 5)}
        empty="Aucune tâche en cours."
        onPress={(task) => navigation.navigate('TaskDetail', { task })}
      />
    </RoleHome>
  );
}
