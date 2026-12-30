import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import {
  resolveHomeSpace,
  roleCodesFromMembership,
} from './role-space';

/** Permissions requises pour accéder à une route module (any of). */
const ROUTE_PERMS: Record<string, string[]> = {
  animals: ['animals.view'],
  batches: ['batches.view'],
  eggs: ['eggs.view', 'eggs.record'],
  milk: ['milk.view', 'milk.record'],
  health: ['health.view', 'health.manage', 'health.report'],
  traceability: ['animals.view', 'batches.view', 'sales.view'],
  inventory: ['inventory.view'],
  employees: ['employees.view', 'employees.manage', 'team.manage'],
  team: ['users.manage'],
  tasks: ['tasks.view', 'tasks.manage', 'tasks.self', 'team.manage'],
  partners: ['partners.view', 'partners.manage'],
  purchasing: [
    'purchases.view',
    'purchases.request',
    'purchases.approve',
    'purchases.receive',
  ],
  sales: ['sales.view', 'sales.manage'],
  invoices: ['invoices.view', 'invoices.manage'],
  treasury: ['finance.view', 'treasury.manage'],
  approvals: ['finance.approve', 'purchases.view'],
  deliveries: ['missions.view', 'missions.manage'],
  courier: ['missions.self'],
  journal: ['journal.view', 'journal.record'],
  subscription: ['subscription.manage'],
  referentials: ['farm.settings', 'batches.manage'],
  payroll: ['employees.manage', 'finance.view', 'payments.view'],
  reports: ['reports.view'],
  performance: ['reports.view', 'animals.view', 'dashboard.view'],
  farmMap: ['dashboard.view', 'batches.view', 'animals.view'],
  compare: ['dashboard.view', 'reports.view'],
  plan: ['batches.view', 'batches.manage', 'health.view', 'health.manage'],
  costs: ['finance.view', 'reports.view'],
  tabaski: ['animals.view', 'sales.view'],
  market: ['sales.view', 'sales.manage'],
  receipts: ['treasury.manage', 'inventory.manage', 'invoices.manage'],
  consolidation: ['reports.view', 'dashboard.view'],
  'owner-reports': ['reports.view', 'reports.owner_submit'],
  support: ['dashboard.view', 'farm.settings', 'users.manage', 'audit.view'],
  'farm-settings': ['farm.settings'],
  audit: ['audit.view'],
};

export function permissionGuard(moduleKey: string): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const required = ROUTE_PERMS[moduleKey];
    if (!required?.length) return true;
    if (auth.hasAnyPermission(...required)) return true;
    const home = resolveHomeSpace(
      roleCodesFromMembership(auth.activeMembership())
    ).path;
    return router.createUrlTree([home]);
  };
}
