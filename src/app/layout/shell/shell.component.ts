import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TokenService } from '../../core/services/token.service';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { AppNotification } from '../../core/models/notification.models';
import { UserRole } from '../../core/models/auth.models';
import { can } from '../../core/utils/permissions';

interface NavItem {
  label: string;
  route: string;
  /** Permission policy module — undefined means always visible
   *  (e.g. Dashboard). Visibility resolves via can(module, 'view',
   *  role) so the nav reads from the single permissions.ts file. */
  module?: Parameters<typeof can>[0];
  icon: string; // SVG path data for the 24x24 viewbox
}

@Component({
  selector: 'app-shell',
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly el = inject(ElementRef<HTMLElement>);
  private readonly notifSvc = inject(NotificationService);
  protected readonly tokens = inject(TokenService);

  protected readonly user = this.tokens.user;
  protected readonly role = computed<UserRole | null>(() => this.user()?.role ?? null);
  protected readonly dropdownOpen = signal(false);
  protected readonly bellOpen = signal(false);
  protected readonly pageTitle = signal('Dashboard');

  // Reactive notification feed via the service signal.
  protected readonly notifications = this.notifSvc.notifications;
  protected readonly unreadCount = this.notifSvc.unreadCount;
  protected readonly badgeText = computed(() => {
    const n = this.unreadCount();
    if (n <= 0) return '';
    return n > 9 ? '9+' : String(n);
  });
  protected readonly recentUnread = computed(() =>
    this.notifications().filter((n) => (n.status || '').toUpperCase() === 'UNREAD').slice(0, 5),
  );

  // Source of truth for which nav items the current role sees is
  // core/utils/permissions.ts. Each entry below either has no module
  // (always visible) or names a permissions module — visibility then
  // delegates to can(module, 'view', role).
  protected readonly allNav: NavItem[] = [
    { label: 'Dashboard',     route: '/app/dashboard',
      icon: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z' },
    { label: 'Assets',        route: '/app/assets',        module: 'asset',
      icon: 'M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5' },
    { label: 'Schedules',     route: '/app/schedules',     module: 'schedule',
      icon: 'M8 2v4M16 2v4M3 9h18M5 5h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z' },
    { label: 'Dispatch',      route: '/app/dispatch',      module: 'dispatch',
      icon: 'M22 12h-4l-3 9L9 3l-3 9H2' },
    { label: 'Demand Response', route: '/app/demand-response', module: 'demandResponseEvent',
      icon: 'M13 2L3 14h9l-1 8 10-12h-9l1-8z' },
    { label: 'Outages',       route: '/app/outages',       module: 'outage',
      icon: 'M12 9v4M12 17h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' },
    { label: 'Incident Tasks', route: '/app/incident-tasks', module: 'incidentTask',
      icon: 'M9 11l3 3 8-8 M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
    { label: 'Work Orders',   route: '/app/work-orders',   module: 'workOrder',
      icon: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z' },
    { label: 'Billing',       route: '/app/billing',       module: 'invoice',
      icon: 'M14 2H6a2 2 0 0 0-2 2v16l4-2 4 2 4-2 4 2V8z M14 2v6h6 M12 18v-2 M12 12v-2' },
    { label: 'Reports',       route: '/app/reports',       module: 'report',
      icon: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M16 13H8 M16 17H8 M10 9H8' },
    { label: 'Notifications', route: '/app/notifications', module: 'notification',
      icon: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9 M13.73 21a2 2 0 0 1-3.46 0' },
    { label: 'Users',         route: '/app/users',         module: 'users',
      icon: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M23 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75' },
    { label: 'Audit Log',     route: '/app/audit-log',     module: 'auditLog',
      icon: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M9 13h6 M9 17h6 M9 9h2' },
  ];

  protected readonly nav = computed<NavItem[]>(() => {
    const r = this.role();
    if (!r) return [];
    return this.allNav.filter((n) => !n.module || can(n.module, 'view', r));
  });

  protected readonly initials = computed(() => {
    const name = this.user()?.name ?? '';
    const parts = name.split(/\s+/).filter(Boolean).slice(0, 2);
    if (parts.length === 0) return 'EG';
    return parts.map((p) => p.charAt(0).toUpperCase()).join('');
  });

  constructor() {
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((e: NavigationEnd) => {
        this.updateTitle(e.urlAfterRedirects || e.url);
        this.dropdownOpen.set(false);
        this.bellOpen.set(false);
      });
    this.updateTitle(this.router.url);
    // Start polling notifications so the bell badge stays current.
    this.notifSvc.startPolling();
  }

  private updateTitle(url: string): void {
    const match = this.allNav.find((n) => url.startsWith(n.route));
    if (match) {
      this.pageTitle.set(match.label);
    } else if (url.includes('/profile')) {
      this.pageTitle.set('Profile');
    } else {
      this.pageTitle.set('EnergyGrid');
    }
  }

  toggleDropdown(event: Event): void {
    event.stopPropagation();
    this.dropdownOpen.update((v) => !v);
    if (this.dropdownOpen()) this.bellOpen.set(false);
  }

  toggleBell(event: Event): void {
    event.stopPropagation();
    this.bellOpen.update((v) => !v);
    if (this.bellOpen()) this.dropdownOpen.set(false);
  }

  @HostListener('document:click', ['$event'])
  onDocClick(event: MouseEvent): void {
    if (!this.dropdownOpen() && !this.bellOpen()) return;
    const target = event.target as HTMLElement | null;
    const inUser = target?.closest?.('.user-block');
    const inBell = target?.closest?.('.bell-block');
    if (!inUser) this.dropdownOpen.set(false);
    if (!inBell) this.bellOpen.set(false);
  }

  goProfile(): void {
    this.dropdownOpen.set(false);
    this.router.navigate(['/app/profile']);
  }

  signOut(): void {
    this.dropdownOpen.set(false);
    this.auth.logout();
  }

  openNotificationsPage(): void {
    this.bellOpen.set(false);
    this.router.navigate(['/app/notifications']);
  }

  markAllRead(event: Event): void {
    event.stopPropagation();
    this.notifSvc.markAllAsRead().subscribe();
  }

  pillFor(n: AppNotification): string {
    switch ((n.severity || '').toUpperCase()) {
      case 'CRITICAL':
      case 'HIGH':   return 'pill rejected';
      case 'MEDIUM': return 'pill pending';
      case 'LOW':    return 'pill active';
      default:       return 'pill muted-pill';
    }
  }

  timeAgo(iso: string): string {
    if (!iso) return '';
    const then = Date.parse(iso);
    if (!Number.isFinite(then)) return '';
    const diff = Math.max(0, Date.now() - then);
    const minutes = Math.round(diff / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.round(hours / 24);
    return `${days}d ago`;
  }

  truncate(s: string, n = 60): string {
    if (!s) return '';
    return s.length <= n ? s : s.slice(0, n - 1) + '…';
  }
}
