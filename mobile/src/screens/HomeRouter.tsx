import React from 'react';
import { useShell } from '../shell/ShellContext';
import { HomeScreen } from './HomeScreen';
import { LivestockHomeScreen } from './LivestockHomeScreen';
import { VetHomeScreen } from './VetHomeScreen';
import { StoreHomeScreen } from './StoreHomeScreen';
import { ManagerHomeScreen } from './ManagerHomeScreen';
import { SalesHomeScreen } from './SalesHomeScreen';
import { AccountantHomeScreen } from './AccountantHomeScreen';
import { OwnerHomeScreen } from './OwnerHomeScreen';
import { AdminHomeScreen } from './AdminHomeScreen';

/** Accueil selon le rôle — même route tab « Home ». */
export function HomeRouter(props: any) {
  const { roleNav } = useShell();
  if (roleNav.homeMode === 'livestock') {
    return <LivestockHomeScreen {...props} />;
  }
  if (roleNav.homeMode === 'vet') {
    return <VetHomeScreen {...props} />;
  }
  if (roleNav.homeMode === 'store') {
    return <StoreHomeScreen {...props} />;
  }
  if (roleNav.homeMode === 'manager') {
    return <ManagerHomeScreen {...props} />;
  }
  if (roleNav.homeMode === 'sales') {
    return <SalesHomeScreen {...props} />;
  }
  if (roleNav.homeMode === 'accountant') {
    return <AccountantHomeScreen {...props} />;
  }
  if (roleNav.homeMode === 'owner') {
    return <OwnerHomeScreen {...props} />;
  }
  if (roleNav.homeMode === 'admin') {
    return <AdminHomeScreen {...props} />;
  }
  return <HomeScreen {...props} />;
}
