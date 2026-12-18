import React from 'react';
import { ListCard, ListRow, Tone } from './blocks';
import { getDb, getMeta } from './db';

export type TaskRow = {
  id: string;
  title: string;
  description?: string;
  status: string;
  priority: string;
  due_at: string | null;
};

export function taskStatus(status: string): { label: string; tone: Tone } {
  if (status === 'COMPLETED') return { label: 'Fait', tone: 'ok' };
  if (status === 'IN_PROGRESS') return { label: 'En cours', tone: 'info' };
  if (status === 'OVERDUE') return { label: 'Retard', tone: 'danger' };
  return { label: 'À faire', tone: 'warn' };
}

const PRIORITIES: Record<string, string> = {
  LOW: 'Priorité basse',
  MEDIUM: 'Priorité normale',
  HIGH: 'Priorité haute',
  URGENT: 'Urgent',
};

export function taskSubtitle(t: TaskRow) {
  const due = t.due_at ? new Date(t.due_at) : null;
  const when =
    due && !Number.isNaN(due.getTime())
      ? `${String(due.getDate()).padStart(2, '0')}/${String(due.getMonth() + 1).padStart(2, '0')}`
      : '';
  return [when, PRIORITIES[t.priority] || PRIORITIES.MEDIUM]
    .filter(Boolean)
    .join(' · ');
}

/** Tâches non terminées du téléphone, échéances les plus proches d'abord. */
export async function loadOpenTasks(): Promise<TaskRow[]> {
  const db = await getDb();
  const farmId = await getMeta('farm_id');
  if (!farmId) return [];
  // Le cache enregistre une échéance absente comme chaîne vide.
  return db.getAllAsync<TaskRow>(
    `SELECT id, title, description, status, priority, due_at FROM tasks_cache
     WHERE farm_id = ? AND status != 'COMPLETED'
     ORDER BY COALESCE(due_at, '') = '', due_at ASC`,
    [farmId]
  );
}

export function TaskList({
  tasks,
  empty,
  onPress,
}: {
  tasks: TaskRow[];
  empty: string;
  onPress: (t: TaskRow) => void;
}) {
  return (
    <ListCard empty={empty}>
      {tasks.map((t) => {
        const s = taskStatus(t.status);
        return (
          <ListRow
            key={t.id}
            icon={t.status === 'COMPLETED' ? 'check' : 'cal'}
            tone={s.tone}
            title={t.title}
            subtitle={taskSubtitle(t)}
            pill={s.label}
            onPress={() => onPress(t)}
          />
        );
      })}
    </ListCard>
  );
}
