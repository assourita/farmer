import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { getMeta } from '../db';
import { pendingCount } from '../sync';
import { onAutoSync } from '../autoSync';
import { getRoleNav, RoleCode, RoleNav } from '../nav/roleNav';

type ShellState = {
  farmName: string;
  roleLabel: string;
  roleCode: RoleCode;
  username: string;
  initials: string;
  notifCount: number;
  roleNav: RoleNav;
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  refreshShell: () => Promise<void>;
  onLoggedOut?: () => void;
};

const ShellContext = createContext<ShellState | null>(null);

function makeInitials(username: string, farmName: string) {
  const src = (username || farmName || 'FM').trim();
  const parts = src.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

export function ShellProvider({
  children,
  onLoggedOut,
}: {
  children: React.ReactNode;
  onLoggedOut?: () => void;
}) {
  const [farmName, setFarmName] = useState('Ferme');
  const [roleLabel, setRoleLabel] = useState('Terrain');
  const [roleCode, setRoleCode] = useState<RoleCode>('EMPLOYEE');
  const [username, setUsername] = useState('');
  const [notifCount, setNotifCount] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const refreshShell = useCallback(async () => {
    const [farm, role, code, user, pending] = await Promise.all([
      getMeta('farm_name'),
      getMeta('role_label'),
      getMeta('role_code'),
      getMeta('username'),
      pendingCount(),
    ]);
    setFarmName(farm || 'Ferme');
    setRoleLabel(role || 'Terrain');
    setRoleCode(code || 'EMPLOYEE');
    setUsername(user || '');
    setNotifCount(pending);
  }, []);

  useEffect(() => {
    refreshShell();
  }, [refreshShell]);

  useEffect(() => {
    return onAutoSync(() => {
      void refreshShell();
    });
  }, [refreshShell]);

  const roleNav = useMemo(() => getRoleNav(roleCode), [roleCode]);

  const value = useMemo<ShellState>(
    () => ({
      farmName,
      roleLabel,
      roleCode,
      username,
      initials: makeInitials(username, farmName),
      notifCount,
      roleNav,
      drawerOpen,
      openDrawer: () => setDrawerOpen(true),
      closeDrawer: () => setDrawerOpen(false),
      refreshShell,
      onLoggedOut,
    }),
    [
      farmName,
      roleLabel,
      roleCode,
      username,
      notifCount,
      roleNav,
      drawerOpen,
      refreshShell,
      onLoggedOut,
    ]
  );

  return (
    <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
  );
}

export function useShell() {
  const ctx = useContext(ShellContext);
  if (!ctx) {
    throw new Error('useShell must be used within ShellProvider');
  }
  return ctx;
}
