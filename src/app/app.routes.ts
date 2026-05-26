import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { policyGuard } from './core/guards/policy.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },

  {
    path: 'login',
    loadComponent: () =>
      import('./modules/auth/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'register',
    loadComponent: () =>
      import('./modules/auth/register/register.component').then((m) => m.RegisterComponent),
  },
  {
    path: 'forget-password',
    loadComponent: () =>
      import('./modules/auth/forget-password/forget-password.component').then(
        (m) => m.ForgetPasswordComponent
      ),
  },
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./modules/auth/reset-password/reset-password.component').then(
        (m) => m.ResetPasswordComponent
      ),
  },

  {
    path: 'app',
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    runGuardsAndResolvers: 'always',
    loadComponent: () =>
      import('./layout/shell/shell.component').then((m) => m.ShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./modules/dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      {
        path: 'assets',
        canActivate: [policyGuard('asset')],
        loadComponent: () =>
          import('./modules/assets/assets.component').then((m) => m.AssetsComponent),
      },
      {
        path: 'schedules',
        canActivate: [policyGuard('schedule')],
        loadComponent: () =>
          import('./modules/schedules/schedules.component').then((m) => m.SchedulesComponent),
      },
      {
        path: 'dispatch',
        canActivate: [policyGuard('dispatch')],
        loadComponent: () =>
          import('./modules/dispatch/dispatch.component').then((m) => m.DispatchComponent),
      },
      {
        path: 'demand-response',
        canActivate: [policyGuard('demandResponseEvent')],
        loadComponent: () =>
          import('./modules/demand-response/demand-response.component').then(
            (m) => m.DemandResponseComponent
          ),
      },
      {
        path: 'outages',
        canActivate: [policyGuard('outage')],
        loadComponent: () =>
          import('./modules/outages/outages.component').then((m) => m.OutagesComponent),
      },
      {
        path: 'incident-tasks',
        canActivate: [policyGuard('incidentTask')],
        loadComponent: () =>
          import('./modules/incident-tasks/incident-tasks.component').then(
            (m) => m.IncidentTasksComponent
          ),
      },
      {
        path: 'work-orders',
        canActivate: [policyGuard('workOrder')],
        loadComponent: () =>
          import('./modules/work-orders/work-orders.component').then((m) => m.WorkOrdersComponent),
      },
      {
        path: 'billing',
        canActivate: [policyGuard('invoice')],
        loadComponent: () =>
          import('./modules/billing/billing.component').then((m) => m.BillingComponent),
      },
      {
        path: 'reports',
        canActivate: [policyGuard('report')],
        loadComponent: () =>
          import('./modules/reports/reports.component').then((m) => m.ReportsComponent),
      },
      {
        path: 'notifications',
        canActivate: [policyGuard('notification')],
        loadComponent: () =>
          import('./modules/notifications/notifications.component').then(
            (m) => m.NotificationsComponent
          ),
      },
      {
        path: 'users',
        canActivate: [policyGuard('users')],
        loadComponent: () =>
          import('./modules/users/users.component').then((m) => m.UsersComponent),
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./modules/profile/profile.component').then((m) => m.ProfileComponent),
      },
      {
        path: 'audit-log',
        canActivate: [policyGuard('auditLog')],
        loadComponent: () =>
          import('./modules/audit-log/audit-log.component').then((m) => m.AuditLogComponent),
      },
    ],
  },

  { path: '**', redirectTo: 'app/dashboard' },
];
