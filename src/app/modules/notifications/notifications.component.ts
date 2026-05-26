import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { NotificationService } from '../../core/services/notification.service';
import { TokenService } from '../../core/services/token.service';
import { AppNotification } from '../../core/models/notification.models';
import { extractErrorMessage } from '../../core/utils/error-message';

/**
 * notification-service has no DELETE endpoint — notifications are
 * never destroyed, only flipped UNREAD ↔ READ. The "Dismiss" action
 * in the spec is therefore wired to PUT /{id}/read.
 */
@Component({
  selector: 'app-notifications',
  imports: [CommonModule, DatePipe],
  templateUrl: './notifications.component.html',
  styleUrl: './notifications.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationsComponent implements OnInit {
  private readonly svc = inject(NotificationService);
  private readonly tokens = inject(TokenService);

  protected readonly rows = signal<AppNotification[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly busyAll = signal(false);

  protected readonly hasUnread = computed(() =>
    this.rows().some((n) => n.status === 'UNREAD'),
  );

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    const user = this.tokens.user();
    const obs = user ? this.svc.listByUser(user.userId) : this.svc.listAll();
    obs.subscribe({
      next: (rows) => {
        this.rows.set(rows ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Failed to load notifications.'));
        this.loading.set(false);
      },
    });
  }

  markAllRead(): void {
    if (this.busyAll() || !this.hasUnread()) return;
    this.busyAll.set(true);
    this.svc.markAllAsRead().subscribe({
      next: () => {
        this.busyAll.set(false);
        // Service updates its signal; mirror into the table.
        this.rows.update((list) => list.map((n) => ({ ...n, status: 'READ' })));
      },
      error: (err) => {
        this.busyAll.set(false);
        this.error.set(extractErrorMessage(err, 'Mark all read failed.'));
      },
    });
  }

  markRead(n: AppNotification): void {
    if (n.status === 'READ') return;
    this.svc.markAsRead(n.id).subscribe({
      next: (updated) => {
        this.rows.update((list) => list.map((row) => row.id === n.id ? updated : row));
      },
      error: (err) => this.error.set(extractErrorMessage(err, 'Mark read failed.')),
    });
  }

  severityPill(s: string | undefined): string {
    switch ((s || '').toUpperCase()) {
      case 'CRITICAL':
      case 'HIGH':    return 'pill rejected';
      case 'MEDIUM':  return 'pill pending';
      case 'LOW':     return 'pill active';
      default:        return 'pill muted-pill';
    }
  }
}
