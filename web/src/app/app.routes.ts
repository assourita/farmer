import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth.guard';
import { permissionGuard } from './core/permission.guard';
import { platformGuard } from './core/platform.guard';
import { ShellComponent } from './layout/shell.component';

export const routes: Routes = [
  // Pas de page d’accueil : l’application s’ouvre sur la connexion.
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./features/password/forgot-password.component').then(
        (m) => m.ForgotPasswordComponent
      ),
  },
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./features/password/reset-password.component').then(
        (m) => m.ResetPasswordComponent
      ),
  },
  {
    path: 'verifier/:token',
    loadComponent: () => import('./features/verify/verify.component').then((m) => m.VerifyComponent),
  },
  {
    path: 'marche',
    loadComponent: () =>
      import('./features/public-market/public-market.component').then((m) => m.PublicMarketComponent),
  },
  {
    path: 'paiement-en-ligne/:id',
    loadComponent: () =>
      import('./features/payment-return/payment-return.component').then(
        (m) => m.PaymentReturnComponent
      ),
  },
  {
    path: 'platform',
    canActivate: [platformGuard],
    loadComponent: () =>
      import('./features/platform/platform-shell.component').then(
        (m) => m.PlatformShellComponent
      ),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/platform/platform-dashboard.component').then(
            (m) => m.PlatformDashboardComponent
          ),
      },
      {
        path: 'farms',
        loadComponent: () =>
          import('./features/platform/platform-farms.component').then(
            (m) => m.PlatformFarmsComponent
          ),
      },
      {
        path: 'farms/new',
        loadComponent: () =>
          import('./features/register/register.component').then((m) => m.RegisterComponent),
      },
      {
        path: 'farms/:id',
        loadComponent: () =>
          import('./features/platform/platform-farm.component').then((m) => m.PlatformFarmComponent),
      },
      {
        path: 'plans',
        loadComponent: () =>
          import('./features/platform/platform-plans.component').then((m) => m.PlatformPlansComponent),
      },
      {
        path: 'payments',
        loadComponent: () =>
          import('./features/platform/platform-payments.component').then((m) => m.PlatformPaymentsComponent),
      },
      {
        path: 'tickets',
        loadComponent: () =>
          import('./features/platform/platform-tickets.component').then((m) => m.PlatformTicketsComponent),
      },
      {
        path: 'licenses',
        loadComponent: () =>
          import('./features/platform/platform-licenses.component').then(
            (m) => m.PlatformLicensesComponent
          ),
      },
    ],
  },
  {
    path: 'app',
    component: ShellComponent,
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('./features/spaces/space-redirect.component').then(
            (m) => m.SpaceRedirectComponent
          ),
      },
      {
        path: 'dashboard',
        canActivate: [permissionGuard('reports')],
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then(
            (m) => m.DashboardComponent
          ),
      },
      {
        path: 'spaces/owner',
        canActivate: [permissionGuard('reports')],
        loadComponent: () =>
          import('./features/spaces/owner/owner-space.component').then(
            (m) => m.OwnerSpaceComponent
          ),
      },
      {
        path: 'consolidation',
        canActivate: [permissionGuard('consolidation')],
        loadComponent: () =>
          import('./features/consolidation/consolidation.component').then(
            (m) => m.ConsolidationComponent
          ),
      },
      {
        path: 'spaces/manager',
        canActivate: [permissionGuard('reports')],
        loadComponent: () =>
          import('./features/spaces/manager/manager-space.component').then(
            (m) => m.ManagerSpaceComponent
          ),
      },
      {
        path: 'approvals',
        canActivate: [permissionGuard('approvals')],
        loadComponent: () =>
          import('./features/approvals/approvals.component').then(
            (m) => m.ApprovalsComponent
          ),
      },
      {
        path: 'deliveries',
        canActivate: [permissionGuard('deliveries')],
        loadComponent: () =>
          import('./features/deliveries/deliveries.component').then((m) => m.DeliveriesComponent),
      },
      {
        path: 'journal',
        canActivate: [permissionGuard('journal')],
        loadComponent: () =>
          import('./features/journal/journal.component').then((m) => m.JournalComponent),
      },
      {
        path: 'subscription',
        canActivate: [permissionGuard('subscription')],
        loadComponent: () =>
          import('./features/subscription/subscription.component').then((m) => m.SubscriptionComponent),
      },
      {
        path: 'courier',
        canActivate: [permissionGuard('courier')],
        loadComponent: () =>
          import('./features/spaces/courier/courier-space.component').then((m) => m.CourierSpaceComponent),
      },
      {
        path: 'courier/history',
        canActivate: [permissionGuard('courier')],
        loadComponent: () =>
          import('./features/spaces/courier/courier-space.component').then((m) => m.CourierSpaceComponent),
      },
      {
        path: 'alerts',
        canActivate: [permissionGuard('reports')],
        loadComponent: () =>
          import('./features/alerts/alerts.component').then(
            (m) => m.AlertsComponent
          ),
      },
      {
        path: 'referentials',
        canActivate: [permissionGuard('referentials')],
        loadComponent: () =>
          import('./features/referentials/referentials.component').then(
            (m) => m.ReferentialsComponent
          ),
      },
      {
        path: 'animals',
        canActivate: [permissionGuard('animals')],
        loadComponent: () =>
          import('./features/animals/animals.component').then(
            (m) => m.AnimalsComponent
          ),
      },
      {
        path: 'animals/:id',
        canActivate: [permissionGuard('animals')],
        loadComponent: () =>
          import('./features/animals/animal-detail.component').then(
            (m) => m.AnimalDetailComponent
          ),
      },
      {
        path: 'batches',
        canActivate: [permissionGuard('batches')],
        loadComponent: () =>
          import('./features/batches/batches.component').then(
            (m) => m.BatchesComponent
          ),
      },
      {
        path: 'eggs',
        canActivate: [permissionGuard('eggs')],
        loadComponent: () =>
          import('./features/eggs/eggs.component').then((m) => m.EggsComponent),
      },
      {
        path: 'milk',
        canActivate: [permissionGuard('milk')],
        loadComponent: () =>
          import('./features/milk/milk.component').then((m) => m.MilkComponent),
      },
      {
        path: 'health',
        canActivate: [permissionGuard('health')],
        loadComponent: () =>
          import('./features/health/health.component').then(
            (m) => m.HealthComponent
          ),
      },
      {
        path: 'traceability',
        canActivate: [permissionGuard('traceability')],
        loadComponent: () =>
          import('./features/traceability/traceability.component').then(
            (m) => m.TraceabilityComponent
          ),
      },
      {
        path: 'inventory',
        canActivate: [permissionGuard('inventory')],
        loadComponent: () =>
          import('./features/inventory/inventory.component').then(
            (m) => m.InventoryComponent
          ),
      },
      {
        path: 'partners',
        canActivate: [permissionGuard('partners')],
        loadComponent: () =>
          import('./features/partners/partners.component').then(
            (m) => m.PartnersComponent
          ),
      },
      {
        path: 'purchasing',
        canActivate: [permissionGuard('purchasing')],
        loadComponent: () =>
          import('./features/purchasing/purchasing.component').then(
            (m) => m.PurchasingComponent
          ),
      },
      {
        path: 'sales',
        canActivate: [permissionGuard('sales')],
        loadComponent: () =>
          import('./features/sales/sales.component').then((m) => m.SalesComponent),
      },
      {
        path: 'invoices',
        canActivate: [permissionGuard('invoices')],
        loadComponent: () =>
          import('./features/invoices/invoices.component').then(
            (m) => m.InvoicesComponent
          ),
      },
      {
        path: 'payroll',
        canActivate: [permissionGuard('payroll')],
        loadComponent: () =>
          import('./features/payroll/payroll.component').then((m) => m.PayrollComponent),
      },
      {
        path: 'receivables',
        canActivate: [permissionGuard('treasury')],
        loadComponent: () =>
          import('./features/receivables/receivables.component').then(
            (m) => m.ReceivablesComponent
          ),
      },
      {
        path: 'treasury',
        canActivate: [permissionGuard('treasury')],
        loadComponent: () =>
          import('./features/treasury/treasury.component').then(
            (m) => m.TreasuryComponent
          ),
      },
      {
        path: 'employees',
        canActivate: [permissionGuard('employees')],
        loadComponent: () =>
          import('./features/employees/employees.component').then(
            (m) => m.EmployeesComponent
          ),
      },
      {
        path: 'team',
        canActivate: [permissionGuard('team')],
        loadComponent: () =>
          import('./features/team/team.component').then((m) => m.TeamComponent),
      },
      {
        path: 'tasks',
        canActivate: [permissionGuard('tasks')],
        loadComponent: () =>
          import('./features/tasks/tasks.component').then((m) => m.TasksComponent),
      },
      {
        path: 'farm-map',
        canActivate: [permissionGuard('farmMap')],
        loadComponent: () =>
          import('./features/farm-map/farm-map.component').then((m) => m.FarmMapComponent),
      },
      {
        path: 'compare',
        canActivate: [permissionGuard('compare')],
        loadComponent: () =>
          import('./features/compare/compare.component').then((m) => m.CompareComponent),
      },
      {
        path: 'help',
        loadComponent: () =>
          import('./features/help/help.component').then((m) => m.HelpComponent),
      },
      {
        path: 'plan',
        canActivate: [permissionGuard('plan')],
        loadComponent: () =>
          import('./features/breeding-plan/breeding-plan.component').then((m) => m.BreedingPlanComponent),
      },
      {
        path: 'costs',
        canActivate: [permissionGuard('costs')],
        loadComponent: () =>
          import('./features/costs/costs.component').then((m) => m.CostsComponent),
      },
      {
        path: 'tabaski',
        canActivate: [permissionGuard('tabaski')],
        loadComponent: () =>
          import('./features/tabaski/tabaski.component').then((m) => m.TabaskiComponent),
      },
      {
        path: 'market',
        canActivate: [permissionGuard('market')],
        loadComponent: () =>
          import('./features/market/market.component').then((m) => m.MarketComponent),
      },
      {
        path: 'receipts',
        canActivate: [permissionGuard('receipts')],
        loadComponent: () =>
          import('./features/receipts/receipts.component').then((m) => m.ReceiptsComponent),
      },
      {
        path: 'performance',
        canActivate: [permissionGuard('performance')],
        loadComponent: () =>
          import('./features/performance/performance.component').then(
            (m) => m.PerformanceComponent
          ),
      },
      {
        path: 'reports',
        canActivate: [permissionGuard('reports')],
        loadComponent: () =>
          import('./features/reports/reports.component').then(
            (m) => m.ReportsComponent
          ),
      },
      {
        path: 'owner-reports',
        canActivate: [permissionGuard('owner-reports')],
        loadComponent: () =>
          import('./features/owner-reports/owner-reports.component').then(
            (m) => m.OwnerReportsComponent
          ),
      },
      {
        path: 'support',
        canActivate: [permissionGuard('support')],
        loadComponent: () =>
          import('./features/support/support.component').then(
            (m) => m.SupportComponent
          ),
      },
      {
        path: 'settings/regional',
        canActivate: [permissionGuard('farm-settings')],
        loadComponent: () =>
          import('./features/farm-settings/farm-settings.component').then(
            (m) => m.FarmSettingsComponent
          ),
      },
      {
        path: 'audit',
        canActivate: [permissionGuard('audit')],
        loadComponent: () =>
          import('./features/audit/audit.component').then(
            (m) => m.AuditComponent
          ),
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./features/profile/profile.component').then(
            (m) => m.ProfileComponent
          ),
      },
    ],
  },
  { path: '**', redirectTo: 'login' },
];
