import React from 'react';
import { useShell } from '../shell/ShellContext';
import { ManagerHomeScreen } from './ManagerHomeScreen';
import { OwnerHomeScreen } from './OwnerHomeScreen';

/** Accueil du gérant ou du propriétaire — même onglet « Home ». */
export function HomeRouter(props: any) {
  const { roleNav } = useShell();
  return roleNav.homeMode === 'manager' ? (
    <ManagerHomeScreen {...props} />
  ) : (
    <OwnerHomeScreen {...props} />
  );
}
