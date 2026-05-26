import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuditService } from '../../core/services/audit.service';
import { AuditLogEntry } from '../../core/models/auth.models';
import { extractErrorMessage } from '../../core/utils/error-message';

@Component({
  selector: 'app-audit-log',
  imports: [CommonModule],
  templateUrl: './audit-log.component.html',
  styleUrl: './audit-log.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuditLogComponent implements OnInit {
  private readonly svc = inject(AuditService);

  protected readonly rows = signal<AuditLogEntry[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.svc.listAll().subscribe({
      next: (rows) => {
        this.rows.set(rows);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Failed to load audit log.'));
        this.loading.set(false);
      },
    });
  }

  /** "Actor" column — full name (or username) of whoever took the
   *  action. Falls back to "User #<id>" if the row only carries an
   *  id, then to "—" when neither is present. */
  actorOf(e: AuditLogEntry): string {
    if (e.name && e.name.trim()) return e.name.trim();
    if (e.userId) return `User #${e.userId}`;
    return '—';
  }

  /** Formats the timestamp as "YYYY-MM-DD, HH:mm" using en-CA for the
   *  date and en-GB for 24h time. Returns "—" for nulls or
   *  unparseable values. */
  formatTime(raw: string | number | undefined | null): string {
    if (raw == null || raw === '') return '—';
    const d = typeof raw === 'number' ? new Date(raw) : new Date(String(raw));
    if (Number.isNaN(d.getTime())) return '—';
    const date = d.toLocaleDateString('en-CA');
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return `${date}, ${time}`;
  }

  truncate(s: string, n = 80): string {
    if (!s) return '';
    return s.length <= n ? s : s.slice(0, n - 1) + '…';
  }
}
