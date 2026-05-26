import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { OutageService } from '../../core/services/outage.service';
import { AssetService } from '../../core/services/asset.service';
import { TokenService } from '../../core/services/token.service';
import { Outage, OutageRequest, OutageSeverity, OutageStatus } from '../../core/models/outage.models';
import { Asset, assetId as assetIdOf, assetNameWithType } from '../../core/models/asset.models';
import { extractErrorMessage } from '../../core/utils/error-message';
import { can } from '../../core/utils/permissions';

type Mode = 'closed' | 'add' | 'edit';

interface OutageRow extends Outage {
  affectedDisplay: string;
}

const LS_KEY = (id: number) => `outage_resolved_${id}`;

@Component({
  selector: 'app-outages',
  imports: [CommonModule, FormsModule],
  templateUrl: './outages.component.html',
  styleUrl: './outages.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OutagesComponent implements OnInit {
  private readonly svc = inject(OutageService);
  private readonly assetSvc = inject(AssetService);
  private readonly tokens = inject(TokenService);

  protected readonly rows = signal<OutageRow[]>([]);
  protected readonly assets = signal<Asset[]>([]);
  protected readonly assetById = signal<Map<number, Asset>>(new Map());
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly role = computed(() => this.tokens.user()?.role ?? '');
  protected readonly canWrite = computed(() => can('outage', 'create', this.role()));

  protected readonly mode = signal<Mode>('closed');
  protected readonly editingId = signal<number | null>(null);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);

  protected assetId = '';
  protected severity: OutageSeverity = 'LOW';
  protected status: OutageStatus = 'OPEN';
  /**
   * Holds an ISO timestamp while the inline form is open. The user
   * can't edit it directly — it's filled automatically when status
   * becomes terminal and cleared when status flips back to OPEN.
   */
  protected resolvedAtValue: string | null = null;

  protected readonly aId = assetIdOf;
  protected readonly aLabel = assetNameWithType;

  private static readonly TERMINAL = new Set<string>(['CLOSED', 'RESOLVED']);
  protected isTerminal(s: string): boolean {
    return OutagesComponent.TERMINAL.has((s || '').toUpperCase());
  }

  /**
   * Resolved At cell formatter.
   *
   * Source of truth, in order:
   *   1. The backend's resolvedAt field. (Set by the service only when
   *      status transitioned to RESOLVED.)
   *   2. localStorage key `outage_resolved_{id}` — written by us after
   *      every save with CLOSED/RESOLVED status, so the value survives
   *      page refreshes even when the backend ignored our request.
   *
   *  Returns "—" when both are unavailable.
   */
  resolvedCell(o: OutageRow): string {
    const api = OutagesComponent.parseDate(o.resolvedAt);
    if (api) return OutagesComponent.formatDateTime(api);

    const ls = this.readLocalResolved(o.id);
    if (ls) return OutagesComponent.formatDateTime(ls);
    return '—';
  }

  reportedCell(o: OutageRow): string {
    const d = OutagesComponent.parseDate(o.reportedAt);
    return d ? OutagesComponent.formatDateTime(d) : '—';
  }

  /** Display value for the read-only field in the inline edit form. */
  protected resolvedDisplay(): string {
    return this.resolvedAtValue
      ? OutagesComponent.formatDateTime(new Date(this.resolvedAtValue))
      : '';
  }

  /** Status dropdown change handler — auto-fills or clears
   *  resolvedAtValue so the user can see what will be persisted. */
  onStatusChange(): void {
    if (this.isTerminal(this.status)) {
      if (!this.resolvedAtValue) {
        this.resolvedAtValue = new Date().toISOString();
      }
    } else {
      this.resolvedAtValue = null;
    }
  }

  private static parseDate(raw: unknown): Date | null {
    if (raw == null || raw === '') return null;
    if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
    const d = new Date(raw as string | number);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  private static formatDateTime(d: Date): string {
    const date = d.toLocaleDateString('en-CA');
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return `${date}  ${time}`;
  }

  private readLocalResolved(id: number): Date | null {
    try {
      const raw = localStorage.getItem(LS_KEY(id));
      return raw ? OutagesComponent.parseDate(raw) : null;
    } catch { return null; }
  }

  private writeLocalResolved(id: number, iso: string): void {
    try { localStorage.setItem(LS_KEY(id), iso); } catch { /* ignore quota */ }
  }

  private clearLocalResolved(id: number): void {
    try { localStorage.removeItem(LS_KEY(id)); } catch { /* ignore */ }
  }

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      outages: this.svc.listOutages(),
      assets: this.assetSvc.list().pipe(catchError(() => of([] as Asset[]))),
    }).subscribe({
      next: ({ outages, assets }) => {
        this.assets.set(assets ?? []);
        const map = new Map<number, Asset>();
        for (const a of assets ?? []) map.set(assetIdOf(a), a);
        this.assetById.set(map);
        // Sweep stale localStorage entries: when the backend has
        // started returning resolvedAt for a row, drop our mirror so
        // future renders don't show a stale value.
        for (const o of outages ?? []) {
          if (o.resolvedAt) this.clearLocalResolved(o.id);
        }
        this.rows.set((outages ?? []).map((o) => ({
          ...o,
          affectedDisplay: this.assetCellFor(o.affectedAssetsJSON),
        })));
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Failed to load outages.'));
        this.loading.set(false);
      },
    });
  }

  openAdd(): void {
    this.assetId = '';
    this.severity = 'LOW';
    this.status = 'OPEN';
    this.resolvedAtValue = null;
    this.editingId.set(null);
    this.formError.set(null);
    this.mode.set('add');
  }

  openEdit(o: OutageRow): void {
    const ids = this.parseAssetIds(o.affectedAssetsJSON);
    this.assetId = ids.length > 0 ? String(ids[0]) : '';
    this.severity = (o.severity as OutageSeverity) || 'LOW';
    this.status = (o.status as OutageStatus) || 'OPEN';

    // Pre-populate: API value wins, then the localStorage mirror.
    const fromApi = OutagesComponent.parseDate(o.resolvedAt);
    const fromLs = this.readLocalResolved(o.id);
    if (fromApi) {
      this.resolvedAtValue = fromApi.toISOString();
    } else if (this.isTerminal(this.status) && fromLs) {
      this.resolvedAtValue = fromLs.toISOString();
    } else {
      this.resolvedAtValue = null;
    }

    this.editingId.set(o.id);
    this.formError.set(null);
    this.mode.set('edit');
  }

  cancel(): void { this.mode.set('closed'); }

  submit(): void {
    this.formError.set(null);

    if (this.mode() === 'edit' && this.editingId() !== null) {
      this.submitting.set(true);

      // Compute the timestamp we'll mirror to localStorage. When the
      // user is moving to a terminal state and we haven't already
      // captured one via onStatusChange (e.g. they typed quickly),
      // stamp now.
      const id = this.editingId()!;
      let resolvedIso: string | null = null;
      if (this.isTerminal(this.status)) {
        resolvedIso = this.resolvedAtValue ?? new Date().toISOString();
      }

      // Backend ignores resolved_at, but we send both casings anyway
      // so the day the backend honors it the value is already there.
      const body: Record<string, unknown> = {
        severity: this.severity,
        status: this.status,
        resolvedAt: resolvedIso,
        resolved_at: resolvedIso,
      };

      this.svc.patchOutage(id, body).subscribe({
        next: () => {
          // Mirror the value (or clear it) so the cell renders
          // correctly even though the API field didn't update.
          if (resolvedIso) this.writeLocalResolved(id, resolvedIso);
          else this.clearLocalResolved(id);

          this.submitting.set(false);
          this.mode.set('closed');
          this.load();
        },
        error: (err) => {
          this.formError.set(extractErrorMessage(err, 'Save failed.'));
          this.submitting.set(false);
        },
      });
      return;
    }

    const idNum = Number(this.assetId);
    if (!Number.isFinite(idNum) || idNum <= 0) { this.formError.set('Asset is required.'); return; }
    const user = this.tokens.getUser();
    const body: OutageRequest = {
      affectedAssets: [String(idNum)],
      severity: this.severity,
      reportedBy: user?.userId ?? 0,
      status: this.status,
    };
    this.submitting.set(true);
    this.svc.createOutage(body).subscribe({
      next: () => {
        this.submitting.set(false);
        this.mode.set('closed');
        this.load();
      },
      error: (err) => {
        this.formError.set(extractErrorMessage(err, 'Report failed.'));
        this.submitting.set(false);
      },
    });
  }

  delete(o: OutageRow): void {
    if (!confirm(`Delete outage #${o.id}?`)) return;
    this.svc.deleteOutage(o.id).subscribe({
      next: () => {
        this.clearLocalResolved(o.id);
        this.load();
      },
      error: (err) => this.error.set(extractErrorMessage(err, 'Delete failed.')),
    });
  }

  private parseAssetIds(raw: string | null | undefined): number[] {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((v) => Number(v)).filter((n) => Number.isFinite(n));
      return [];
    } catch { return []; }
  }

  private assetCellFor(raw: string | null | undefined): string {
    const ids = this.parseAssetIds(raw);
    if (ids.length === 0) return '—';
    return ids
      .map((id) => {
        const a = this.assetById().get(id);
        return a ? assetNameWithType(a) : `Asset #${id}`;
      })
      .join(', ');
  }
}
