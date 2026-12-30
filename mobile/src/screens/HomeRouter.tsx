import React from 'react';
import { useShell } from '../shell/ShellContext';
import { CourierHomeScreen } from './CourierScreens';
import { ManagerHomeScreen } from './ManagerHomeScreen';
import { OwnerHomeScreen } from './OwnerHomeScreen';

/** Accueil selon le rôle — même onglet « Home ». */
export function HomeRouter(props: any) {
  const { roleNav } = useShell();
  if (roleNav.homeMode === 'courier') return <CourierHomeScreen {...props} />;
  return roleNav.homeMode === 'manager' ? (
    <ManagerHomeScreen {...props} />
  ) : (
    <OwnerHomeScreen {...props} />
  );
}
