import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { TokenService } from '../../core/services/token.service';
import { AssetService } from '../../core/services/asset.service';
import { OutageService } from '../../core/services/outage.service';
import { WorkOrderService } from '../../core/services/workorder.service';
import { Asset, assetCapacity, assetStatus } from '../../core/models/asset.models';
import { can } from '../../core/utils/permissions';

interface ModuleCard {
  label: string;
  description: string;
  route: string;
  /** Visibility delegates to can(module, 'view', role). */
  module: Parameters<typeof can>[0];
  icon: string;
}

interface Kpi {
  label: string;
  value: string;
  icon: string;
}

@Component({
  selector: 'app-dashboard',
  imports: [CommonModule, RouterLink],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent implements OnInit {
  protected readonly tokens = inject(TokenService);
  private readonly assetSvc = inject(AssetService);
  private readonly outageSvc = inject(OutageService);
  private readonly woSvc = inject(WorkOrderService);

  protected readonly user = this.tokens.user;
  protected readonly kpisLoading = signal(true);
  protected readonly activeAssets = signal<string>('—');
  protected readonly totalCapacity = signal<string>('—');
  protected readonly openOutages = signal<string>('—');
  protected readonly pendingWorkOrders = signal<string>('—');

  private readonly allCards: ModuleCard[] = [
    { label: 'Assets',        description: 'Browse and manage generating assets.',
      route: '/app/assets',        module: 'asset',
      icon: 'M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5' },
    { label: 'Schedules',     description: 'Plan and review generation schedules.',
      route: '/app/schedules',     module: 'schedule',
      icon: 'M8 2v4M16 2v4M3 9h18M5 5h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z' },
    { label: 'Dispatch',      description: 'Execute and audit dispatch records.',
      route: '/app/dispatch',      module: 'dispatch',
      icon: 'M22 12h-4l-3 9L9 3l-3 9H2' },
    { label: 'Demand Response', description: 'Run DR programs, events, and verify reductions.',
      route: '/app/demand-response', module: 'demandResponseEvent',
      icon: 'M13 2L3 14h9l-1 8 10-12h-9l1-8z' },
    { label: 'Outages',       description: 'Report outages and track resolution.',
      route: '/app/outages',       module: 'outage',
      icon: 'M12 9v4M12 17h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' },
    { label: 'Incident Tasks', description: 'Triage outage tasks with evidence.',
      route: '/app/incident-tasks', module: 'incidentTask',
      icon: 'M9 11l3 3 8-8 M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
    { label: 'Work Orders',   description: 'Create and assign field work orders.',
      route: '/app/work-orders',   module: 'workOrder',
      icon: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z' },
    { label: 'Billing',       description: 'View invoices and record payments.',
      route: '/app/billing',       module: 'invoice',
      icon: 'M14 2H6a2 2 0 0 0-2 2v16l4-2 4 2 4-2 4 2V8z M14 2v6h6' },
    { label: 'Reports',       description: 'Export CSV reports across scopes.',
      route: '/app/reports',       module: 'report',
      icon: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M16 13H8 M16 17H8' },
    { label: 'Notifications', description: 'See system alerts and updates.',
      route: '/app/notifications', module: 'notification',
      icon: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9 M13.73 21a2 2 0 0 1-3.46 0' },
    { label: 'Users',         description: 'Approve registrations and manage access.',
      route: '/app/users',         module: 'users',
      icon: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M23 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75' },
  ];

  protected readonly cards = computed<ModuleCard[]>(() => {
    const role = this.user()?.role;
    if (!role) return [];
    return this.allCards.filter((c) => can(c.module, 'view', role));
  });

  /** CUSTOMER's dashboard is a navigation hub for their own billing
   *  / DR / notifications — operational KPIs (assets/outages/work
   *  orders) aren't relevant to them and trying to fetch them just
   *  produces a wall of zeros and silent 403s. */
  protected readonly showKpis = computed(() => this.user()?.role !== 'CUSTOMER');

  // SVG paths for the KPI tiles. Reused via [attr.d] in the template.
  protected readonly kpiIcons = {
    bolt: 'M13 2L3 14h9l-1 8 10-12h-9l1-8z',
    chart: 'M3 3v18h18 M7 15l4-4 4 4 6-7',
    warn: 'M12 9v4M12 17h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z',
    wrench: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
  };

  ngOnInit(): void {
    // Skip the KPI fetch entirely for CUSTOMER — those APIs would
    // all 403 for them and the cards aren't rendered anyway.
    if (!this.showKpis()) {
      this.kpisLoading.set(false);
      return;
    }
    forkJoin({
      assets: this.assetSvc.list().pipe(catchError(() => of([] as Asset[]))),
      outages: this.outageSvc.listOutages().pipe(catchError(() => of([] as any[]))),
      workOrders: this.woSvc.list().pipe(catchError(() => of([] as any[]))),
    }).subscribe(({ assets, outages, workOrders }) => {
      const active = assets.filter((a) => (assetStatus(a) || '').toUpperCase() === 'ACTIVE').length;
      const totalKw = assets.reduce((sum, a) => sum + (assetCapacity(a) || 0), 0);
      const open = (outages || []).filter((o: any) =>
        ['OPEN', 'IN_PROGRESS'].includes((o.status || '').toUpperCase()),
      ).length;
      const pending = (workOrders || []).filter((w: any) =>
        ['OPEN', 'PENDING', 'ASSIGNED', 'IN_PROGRESS'].includes((w.status || '').toUpperCase()),
      ).length;

      this.activeAssets.set(String(active));
      this.totalCapacity.set(this.fmtKw(totalKw));
      this.openOutages.set(String(open));
      this.pendingWorkOrders.set(String(pending));
      this.kpisLoading.set(false);
    });
  }

  private fmtKw(n: number): string {
    if (!Number.isFinite(n)) return '—';
    if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
    if (Number.isInteger(n)) return String(n);
    return n.toFixed(1);
  }
}
