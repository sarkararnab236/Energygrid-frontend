import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AdminService } from '../../core/services/admin.service';
import { AdminUser } from '../../core/models/auth.models';
import { extractErrorMessage } from '../../core/utils/error-message';

interface UserRow extends AdminUser {
  msg?: { text: string; tone: 'success' | 'error' };
  busy?: boolean;
}

/**
 * Admin Users page.
 *
 * Registration behaviour the admin should know about:
 *  - Backend's `@PrePersist` auto-activates CUSTOMER users on registration.
 *    They never appear in the pending list and need no approval action.
 *  - Every other role (OPERATOR, TECHNICIAN, PRODUCER, AUDITOR, ADMIN)
 *    starts with status=PENDING and is blocked from logging in until
 *    an admin approves them here.
 *
 * Backend mapping for the action buttons:
 *  - Approve   → PUT  /api/admin/users/{id}/approve  (PENDING → ACTIVE)
 *  - Reject    → DELETE /api/admin/users/{id}        (soft-delete; never logs in)
 *  - Deactivate→ DELETE /api/admin/users/{id}        (soft-delete an active user)
 *  - Restore   → PUT  /api/admin/users/{id}/restore  (undo soft-delete)
 *
 * There is no PATCH /users/{id} endpoint for arbitrary status changes —
 * those four explicit actions are the entire mutation surface.
 */
@Component({
  selector: 'app-users',
  imports: [CommonModule],
  templateUrl: './users.component.html',
  styleUrl: './users.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsersComponent implements OnInit {
  private readonly svc = inject(AdminService);

  protected readonly rows = signal<UserRow[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly totalCount = computed(() => this.rows().length);
  protected readonly pendingCount = computed(() =>
    this.rows().filter((u) => (u.status ?? '').toUpperCase() === 'PENDING' && !u.deleted).length,
  );

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.svc.list().subscribe({
      next: (rows) => {
        this.rows.set((rows ?? []).map((u) => ({ ...u })));
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Failed to load users.'));
        this.loading.set(false);
      },
    });
  }

  protected isPending(u: UserRow): boolean {
    return (u.status ?? '').toUpperCase() === 'PENDING' && !u.deleted;
  }
  protected isActive(u: UserRow): boolean {
    return (u.status ?? '').toUpperCase() === 'ACTIVE' && !u.deleted;
  }
  protected isCustomer(u: UserRow): boolean {
    return (u.role ?? '').toUpperCase() === 'CUSTOMER';
  }
  /**
   * Resolve and format the "Registered At" cell.
   *
   *   Source order:
   *     1. API timestamp on the row. Tolerated shapes — ISO string,
   *        Jackson LocalDateTime array, epoch ms. Tolerated keys —
   *        createdAt | created_at | registered_at | registeredAt |
   *        created | joinedAt | joined_at.
   *     2. localStorage mirror written at registration time
   *        (`user_registered_{userId}` first, then
   *        `user_registered_{lowercased email}`). Covers legacy users
   *        whose row predates the backend's @PrePersist hook and any
   *        future case where the API field comes back null.
   *
   *   Output format: "YYYY-MM-DD  HH:mm" (two spaces between) —
   *   matches the Outages page formatter for app-wide consistency.
   */
  protected formatRegistered(u: UserRow): string {
    const d = UsersComponent.parseApi(u) ?? this.readLocalStamp(u);
    if (!d || Number.isNaN(d.getTime())) return '—';
    const date = d.toLocaleDateString('en-CA');
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return `${date}  ${time}`;
  }

  private static parseApi(u: UserRow): Date | null {
    const any = u as any;
    const raw = u.createdAt
      ?? any.created_at
      ?? any.registered_at
      ?? any.registeredAt
      ?? any.created
      ?? any.joinedAt
      ?? any.joined_at
      ?? null;
    if (raw == null || raw === '') return null;
    if (Array.isArray(raw)) {
      const [y, mo = 1, da = 1, h = 0, mi = 0, s = 0] = raw as number[];
      return new Date(y, (mo as number) - 1, da, h, mi, s);
    }
    if (typeof raw === 'number') return new Date(raw);
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  private readLocalStamp(u: UserRow): Date | null {
    try {
      const byId = u.userId ? localStorage.getItem(`user_registered_${u.userId}`) : null;
      const byEmail = u.email
        ? localStorage.getItem(`user_registered_${u.email.toLowerCase()}`)
        : null;
      const raw = byId || byEmail;
      if (!raw) return null;
      const d = new Date(raw);
      return Number.isNaN(d.getTime()) ? null : d;
    } catch { return null; }
  }

  protected pillClass(u: UserRow): string {
    if (u.deleted) return 'pill deleted';
    switch ((u.status ?? '').toUpperCase()) {
      case 'ACTIVE':   return 'pill active';
      case 'PENDING':  return 'pill pending';
      case 'INACTIVE': return 'pill inactive';
      default:         return 'pill muted-pill';
    }
  }
  protected pillLabel(u: UserRow): string {
    if (u.deleted) return 'deleted';
    return (u.status ?? '').toLowerCase() || 'unknown';
  }

  approve(u: UserRow): void {
    this.run(u, this.svc.approve(u.userId), 'User approved', (row) => {
      row.status = 'ACTIVE';
      row.deleted = false;
    });
  }

  reject(u: UserRow): void {
    // Reject == soft-delete. The user stays in the list (marked as
    // deleted) so the admin can restore them if it was a mistake.
    this.run(u, this.svc.softDelete(u.userId), 'User rejected', (row) => {
      row.status = 'INACTIVE';
      row.deleted = true;
    });
  }

  deactivate(u: UserRow): void {
    this.run(u, this.svc.softDelete(u.userId), 'User deactivated', (row) => {
      row.status = 'INACTIVE';
      row.deleted = true;
    });
  }

  restore(u: UserRow): void {
    this.run(u, this.svc.restore(u.userId), 'User restored', (row) => {
      row.deleted = false;
      // Backend restores to ACTIVE on the happy path.
      row.status = 'ACTIVE';
    });
  }

  private run(
    u: UserRow,
    call: ReturnType<AdminService['approve']>,
    successMsg: string,
    mutate: (row: UserRow) => void,
  ): void {
    if (u.busy) return;
    this.rows.update((list) => list.map((r) =>
      r.userId === u.userId ? { ...r, busy: true, msg: undefined } : r
    ));
    call.subscribe({
      next: () => {
        this.rows.update((list) => list.map((r) => {
          if (r.userId !== u.userId) return r;
          const next = { ...r };
          mutate(next);
          next.busy = false;
          next.msg = { text: `✓ ${successMsg}`, tone: 'success' };
          return next;
        }));
        setTimeout(() => this.clearMsg(u.userId), 3000);
      },
      error: (err) => {
        const text = extractErrorMessage(err, 'Action failed.');
        this.rows.update((list) => list.map((r) =>
          r.userId === u.userId ? { ...r, busy: false, msg: { text, tone: 'error' as const } } : r
        ));
        setTimeout(() => this.clearMsg(u.userId), 5000);
      },
    });
  }

  private clearMsg(userId: number): void {
    this.rows.update((list) => list.map((r) =>
      r.userId === userId ? { ...r, msg: undefined } : r
    ));
  }
}
