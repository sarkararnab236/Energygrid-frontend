import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { AssetService } from '../../core/services/asset.service';
import { SchedulingService } from '../../core/services/scheduling.service';
import { OutageService } from '../../core/services/outage.service';
import { WorkOrderService } from '../../core/services/workorder.service';
import { BillingService } from '../../core/services/billing.service';
import { extractErrorMessage } from '../../core/utils/error-message';

type Scope = 'assets' | 'schedules' | 'dispatch' | 'outages' | 'work-orders' | 'invoices';

@Component({
  selector: 'app-reports',
  imports: [CommonModule, FormsModule],
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportsComponent {
  private readonly assets = inject(AssetService);
  private readonly sched = inject(SchedulingService);
  private readonly outage = inject(OutageService);
  private readonly workorder = inject(WorkOrderService);
  private readonly billing = inject(BillingService);

  protected scope: Scope = 'assets';
  protected from = '';
  protected to = '';

  protected readonly downloading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly ok = signal<string | null>(null);

  download(): void {
    this.error.set(null);
    this.ok.set(null);

    if (this.from && this.to && this.from > this.to) {
      this.error.set('"From" date must be before "To" date.');
      return;
    }

    this.downloading.set(true);
    this.fetch(this.scope).subscribe({
      next: (rows) => {
        const filtered = this.filterByDate(rows, this.scope, this.from, this.to);
        const csv = this.toCsv(filtered);
        this.triggerDownload(csv, `${this.scope}-${this.timestamp()}.csv`);
        this.ok.set(`Exported ${filtered.length} row(s).`);
        this.downloading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Failed to fetch data.'));
        this.downloading.set(false);
      },
    });
  }

  private fetch(scope: Scope): Observable<unknown[]> {
    switch (scope) {
      case 'assets':      return this.assets.list() as Observable<unknown[]>;
      case 'schedules':   return this.sched.listSchedules() as Observable<unknown[]>;
      case 'dispatch':    return this.sched.listDispatches() as Observable<unknown[]>;
      case 'outages':     return this.outage.listOutages() as Observable<unknown[]>;
      case 'work-orders': return this.workorder.list() as Observable<unknown[]>;
      case 'invoices':    return this.billing.listInvoices() as Observable<unknown[]>;
    }
  }

  // Map each scope to the field that represents its "date" so a date-range
  // filter actually means something across heterogeneous shapes.
  private dateFieldFor(scope: Scope): string | null {
    switch (scope) {
      case 'assets':      return 'CommissionedAt';
      case 'schedules':   return 'startAt';
      case 'dispatch':    return 'executedAt';
      case 'outages':     return 'reportedAt';
      case 'work-orders': return 'createdAt';
      case 'invoices':    return 'createdAt';
    }
  }

  private filterByDate(rows: unknown[], scope: Scope, from: string, to: string): unknown[] {
    if (!from && !to) return rows;
    const field = this.dateFieldFor(scope);
    if (!field) return rows;
    const fromMs = from ? Date.parse(from + 'T00:00:00') : null;
    const toMs = to ? Date.parse(to + 'T23:59:59') : null;
    return rows.filter((r) => {
      const raw = (r as Record<string, unknown>)[field];
      if (typeof raw !== 'string' || !raw) return true;
      const ms = Date.parse(raw);
      if (!Number.isFinite(ms)) return true;
      if (fromMs !== null && ms < fromMs) return false;
      if (toMs !== null && ms > toMs) return false;
      return true;
    });
  }

  private toCsv(rows: unknown[]): string {
    if (rows.length === 0) return '';
    const headerSet = new Set<string>();
    for (const r of rows) {
      if (r && typeof r === 'object') {
        for (const k of Object.keys(r)) headerSet.add(k);
      }
    }
    const headers = Array.from(headerSet);
    const lines = [headers.join(',')];
    for (const r of rows) {
      const obj = (r as Record<string, unknown>) ?? {};
      lines.push(headers.map((h) => this.csvCell(obj[h])).join(','));
    }
    return lines.join('\r\n');
  }

  private csvCell(v: unknown): string {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  private triggerDownload(csv: string, filename: string): void {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  private timestamp(): string {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  }
}
