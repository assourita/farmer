import React, { useCallback, useState } from 'react';
import { Alert, Text } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { createTaskOnline, fetchEmployees } from '../api';
import { Banner, Pill, Segmented } from '../blocks';
import {
  ChipRow,
  confirmQueued,
  DayPicker,
  FormPage,
  InfoCard,
  SelectField,
  TextBox,
} from '../form';
import { useShell } from '../shell/ShellContext';
import { enqueueOperation, getCachedTasks, runFullSync } from '../sync';
import { TaskList, TaskRow, taskStatus, taskSubtitle } from '../taskRows';
import { colors } from '../theme';
import { PrimaryButton } from '../ui';
import NetInfo from '@react-native-community/netinfo';

type Filter = 'TODO' | 'IN_PROGRESS' | 'COMPLETED';

const EMPTY: Record<Filter, string> = {
  TODO: 'Aucune tâche à faire.',
  IN_PROGRESS: 'Aucune tâche en cours.',
  COMPLETED: 'Aucune tâche terminée.',
};

export function TasksScreen({ navigation }: any) {
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [filter, setFilter] = useState<Filter>('TODO');

  useFocusEffect(
    useCallback(() => {
      void getCachedTasks().then((rows) => setTasks(rows as TaskRow[]));
    }, [])
  );

  const by = (f: Filter) =>
    tasks
      .filter((t) =>
        f === 'TODO'
          ? t.status === 'TODO' || t.status === 'OVERDUE'
          : t.status === f
      )
      .sort((a, b) =>
        (a.due_at || '9999').localeCompare(b.due_at || '9999')
      );
  const count = (f: Filter) => (by(f).length ? ` (${by(f).length})` : '');

  return (
    <FormPage
      footer={
        <PrimaryButton
          label="Nouvelle tâche"
          onPress={() => navigation.navigate('TaskForm')}
        />
      }
    >
      <Segmented
        options={[
          { key: 'TODO', label: `À faire${count('TODO')}` },
          { key: 'IN_PROGRESS', label: `En cours${count('IN_PROGRESS')}` },
          { key: 'COMPLETED', label: 'Faites' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <TaskList
        tasks={by(filter)}
        empty={EMPTY[filter]}
        onPress={(task) => navigation.navigate('TaskDetail', { task })}
      />
    </FormPage>
  );
}

export function TaskDetailScreen({ navigation, route }: any) {
  const task: TaskRow = route.params.task;
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const status = taskStatus(task.status);

  const update = async (next: 'IN_PROGRESS' | 'COMPLETED', title: string) => {
    setBusy(true);
    try {
      await enqueueOperation('UPDATE_TASK_STATUS', {
        task_id: task.id,
        status: next,
        note: note.trim() || 'Mise à jour depuis le téléphone',
      });
      await confirmQueued(title);
      navigation.goBack();
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        task.status === 'COMPLETED' ? null : (
          <>
            {task.status !== 'IN_PROGRESS' && (
              <PrimaryButton
                label="Commencer"
                onPress={() => update('IN_PROGRESS', 'Tâche commencée')}
                busy={busy}
              />
            )}
            <PrimaryButton
              label="Marquer comme faite"
              onPress={() => update('COMPLETED', 'Tâche terminée')}
              busy={busy}
            />
          </>
        )
      }
    >
      <Pill label={status.label} tone={status.tone} />
      <Text style={{ color: colors.greenDeep, fontSize: 20, fontWeight: '800' }}>
        {task.title}
      </Text>
      <InfoCard
        rows={[
          ['Échéance et priorité', taskSubtitle(task)],
          ['Consignes', task.description],
        ]}
      />
      {task.status !== 'COMPLETED' && (
        <TextBox
          label="Remarque (facultatif)"
          value={note}
          onChangeText={setNote}
          multiline
        />
      )}
    </FormPage>
  );
}

/** Rôles qui peuvent confier une tâche à quelqu'un. */
const CAN_ASSIGN = new Set(['FARM_MANAGER', 'LIVESTOCK_MANAGER']);

export function TaskFormScreen({ navigation }: any) {
  const { roleCode } = useShell();
  const canAssign = CAN_ASSIGN.has(roleCode);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [due, setDue] = useState('');
  const [employee, setEmployee] = useState('');
  const [employees, setEmployees] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const net = await NetInfo.fetch();
        setOnline(!!net.isConnected);
        if (net.isConnected && canAssign) {
          setEmployees(await fetchEmployees('ACTIVE').catch(() => []));
        }
      })();
    }, [canAssign])
  );

  const save = async () => {
    if (!title.trim()) {
      Alert.alert('Titre manquant', 'Indiquez ce qu’il faut faire.');
      return;
    }
    setBusy(true);
    try {
      const base = {
        title: title.trim(),
        description: description.trim(),
        priority,
      };
      if (online) {
        await createTaskOnline({
          ...base,
          due_at: due ? `${due}T18:00:00Z` : null,
          assigned_employee: employee || null,
        });
        // La liste se lit dans le téléphone : on la rafraîchit aussitôt.
        await runFullSync().catch(() => null);
      } else {
        await enqueueOperation('CREATE_TASK', { ...base, status: 'TODO' });
        await confirmQueued('Tâche enregistrée');
      }
      navigation.goBack();
    } catch (e: any) {
      Alert.alert('Tâche non créée', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={<PrimaryButton label="Créer la tâche" onPress={save} busy={busy} />}
    >
      <TextBox
        label="Titre"
        value={title}
        onChangeText={setTitle}
        placeholder="Ex. Vaccination du lot P-12"
      />
      {online ? (
        <>
          {canAssign && (
            <SelectField
              label="Confier à"
              value={employee}
              onChange={setEmployee}
              clearLabel="Sans affectation"
              options={employees.map((e) => ({
                key: e.id,
                label: `${e.first_name || ''} ${e.last_name || ''}`.trim(),
              }))}
            />
          )}
          <DayPicker
            label="Échéance"
            value={due}
            onChange={setDue}
            days={[0, 1, 2, 3, 7]}
          />
        </>
      ) : (
        <Banner
          icon="wifiOff"
          tone="warn"
          text="Hors ligne : l’échéance et la personne se choisissent avec le réseau."
        />
      )}
      <ChipRow
        label="Priorité"
        value={priority}
        onChange={setPriority}
        options={[
          { key: 'LOW', label: 'Basse' },
          { key: 'MEDIUM', label: 'Normale' },
          { key: 'HIGH', label: 'Haute' },
        ]}
      />
      <TextBox
        label="Consignes (facultatif)"
        value={description}
        onChangeText={setDescription}
        multiline
      />
    </FormPage>
  );
}
