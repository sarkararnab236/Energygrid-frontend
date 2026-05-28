import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },

  {
    path: 'login',
    loadComponent: () => import('./modules/auth/login/login.component').then(m => m.LoginComponent),
  },
  {
    path: 'register',
    loadComponent: () => import('./modules/auth/register/register.component').then(m => m.RegisterComponent),
  },
  { path: 'forget-password', redirectTo: 'login' },
  { path: 'reset-password', redirectTo: 'login' },

  {
    path: 'app',
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    loadComponent: () => import('./layout/shell/shell.component').then(m => m.ShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },

      {
        path: 'dashboard',
        loadComponent: () => import('./modules/dashboard/dashboard.component').then(m => m.DashboardComponent),
      },
      {
        path: 'assets',
        canActivate: [roleGuard(['ADMIN', 'OPERATOR', 'PRODUCER', 'AUDITOR'])],
        loadComponent: () => import('./modules/assets/assets.component').then(m => m.AssetsComponent),
      },
      {
        path: 'schedules',
        canActivate: [roleGuard(['ADMIN', 'OPERATOR', 'TECHNICIAN', 'PRODUCER', 'AUDITOR'])],
        loadComponent: () => import('./modules/schedules/schedules.component').then(m => m.SchedulesComponent),
      },
      {
        path: 'dispatch',
        canActivate: [roleGuard(['ADMIN', 'OPERATOR', 'AUDITOR'])],
        loadComponent: () => import('./modules/dispatch/dispatch.component').then(m => m.DispatchComponent),
      },
      {
        path: 'demand-response',
        canActivate: [roleGuard(['ADMIN', 'OPERATOR', 'PRODUCER', 'CUSTOMER', 'AUDITOR'])],
        loadComponent: () => import('./modules/demand-response/demand-response.component').then(m => m.DemandResponseComponent),
      },
      {
        path: 'outages',
        canActivate: [roleGuard(['ADMIN', 'OPERATOR', 'TECHNICIAN', 'AUDITOR'])],
        loadComponent: () => import('./modules/outages/outages.component').then(m => m.OutagesComponent),
      },
      {
        path: 'incident-tasks',
        canActivate: [roleGuard(['ADMIN', 'OPERATOR', 'TECHNICIAN', 'AUDITOR'])],
        loadComponent: () => import('./modules/incident-tasks/incident-tasks.component').then(m => m.IncidentTasksComponent),
      },
      {
        path: 'work-orders',
        canActivate: [roleGuard(['ADMIN', 'OPERATOR', 'TECHNICIAN', 'AUDITOR'])],
        loadComponent: () => import('./modules/work-orders/work-orders.component').then(m => m.WorkOrdersComponent),
      },
      {
        path: 'billing',
        canActivate: [roleGuard(['ADMIN', 'AUDITOR', 'CUSTOMER'])],
        loadComponent: () => import('./modules/billing/billing.component').then(m => m.BillingComponent),
      },
      {
        path: 'reports',
        canActivate: [roleGuard(['ADMIN', 'OPERATOR', 'AUDITOR'])],
        loadComponent: () => import('./modules/reports/reports.component').then(m => m.ReportsComponent),
      },
      {
        path: 'notifications',
        canActivate: [roleGuard(['ADMIN', 'OPERATOR', 'TECHNICIAN', 'PRODUCER', 'CUSTOMER', 'AUDITOR'])],
        loadComponent: () => import('./modules/notifications/notifications.component').then(m => m.NotificationsComponent),
      },
      {
        path: 'users',
        canActivate: [roleGuard(['ADMIN'])],
        loadComponent: () => import('./modules/users/users.component').then(m => m.UsersComponent),
      },
      {
        path: 'profile',
        loadComponent: () => import('./modules/profile/profile.component').then(m => m.ProfileComponent),
      },
      {
        path: 'audit-log',
        canActivate: [roleGuard(['ADMIN', 'AUDITOR'])],
        loadComponent: () => import('./modules/audit-log/audit-log.component').then(m => m.AuditLogComponent),
      },
    ],
  },

  { path: '**', redirectTo: 'app/dashboard' },
];
