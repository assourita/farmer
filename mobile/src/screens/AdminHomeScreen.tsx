import React, { useCallback, useState } from 'react';
import { fetchFarmBackups, fetchFarmMembers } from '../api';
import { ListCard, ListRow, SectionHead } from '../blocks';
import { RoleHome } from '../components/RoleHome';
import { labelForRole, navigateRoleTarget, TabKey } from '../nav/roleNav';

function memberName(m: any) {
  return m.user_label || m.username || 'Compte';
}

function memberRoles(m: any) {
  const codes: string[] = m.role_codes?.length
    ? m.role_codes
    : [m.role_code].filter(Boolean);
  return codes.map((c) => labelForRole(c)).join(', ') || 'Sans rôle';
}

export function AdminHomeScreen({ navigation }: any) {
  const [members, setMembers] = useState<any[]>([]);
  const [backup, setBackup] = useState('—');

  const load = useCallback(async (online: boolean) => {
    if (!online) return;
    const [list, backups] = await Promise.all([
      fetchFarmMembers(),
      fetchFarmBackups().catch(() => null),
    ]);
    setMembers(list);
    if (backups) {
      const last = (backups as any[])
        .map((b) => String(b.created_at || ''))
        .sort()
        .pop();
      setBackup(last ? `${last.slice(8, 10)}/${last.slice(5, 7)}` : 'Aucune');
    }
  }, []);

  const tab = (name: TabKey) => () =>
    navigateRoleTarget(navigation, { kind: 'tab', name });
  const stack = (name: string) => () =>
    navigateRoleTarget(navigation, { kind: 'stack', name });
  const active = members.filter((m) => m.is_active).length;

  return (
    <RoleHome
      roleKey="admin"
      subtitle="Comptes, rôles et réglages"
      load={load}
      offlineNote="L’administration a besoin du réseau."
      kpis={[
        {
          label: 'Comptes actifs',
          value: members.length ? active : '—',
          onPress: tab('Team'),
        },
        {
          label: 'Inactifs',
          value: members.length ? members.length - active : '—',
          onPress: tab('Team'),
        },
        {
          label: 'Dernière sauvegarde',
          value: backup,
          onPress: stack('Backups'),
        },
      ]}
      actions={[
        { label: 'Inviter', icon: 'users', onPress: tab('Team') },
        { label: 'Réglages', icon: 'shield', onPress: tab('Settings') },
        { label: 'Installations', icon: 'home', onPress: stack('Facilities') },
        { label: 'Audit', icon: 'list', onPress: stack('Audit') },
      ]}
    >
      <SectionHead title="Équipe" action="Tout voir" onAction={tab('Team')} />
      <ListCard empty="Aucun compte à afficher.">
        {members.slice(0, 5).map((m) => (
          <ListRow
            key={m.id}
            icon="users"
            tone={m.is_active ? 'ok' : 'neutral'}
            title={memberName(m)}
            subtitle={memberRoles(m)}
            pill={m.is_active ? 'Actif' : 'Inactif'}
            onPress={tab('Team')}
          />
        ))}
      </ListCard>
    </RoleHome>
  );
}
