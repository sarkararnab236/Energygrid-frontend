import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { SchedulingService } from '../../core/services/scheduling.service';
import { AssetService } from '../../core/services/asset.service';
import { TokenService } from '../../core/services/token.service';
import { GenerationSchedule, ScheduleRequest } from '../../core/models/scheduling.models';
import { Asset, assetId, assetName, assetNameWithType, assetType } from '../../core/models/asset.models';
import { extractErrorMessage } from '../../core/utils/error-message';
import { can } from '../../core/utils/permissions';

@Component({
  selector: 'app-schedules',
  imports: [CommonModule, FormsModule, DatePipe],
  templateUrl: './schedules.component.html',
  styleUrl: './schedules.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SchedulesComponent implements OnInit {
  private readonly svc = inject(SchedulingService);
  private readonly assetSvc = inject(AssetService);
  private readonly tokens = inject(TokenService);

  protected readonly rows = signal<GenerationSchedule[]>([]);
  protected readonly assets = signal<Asset[]>([]);
  protected readonly assetById = signal<Map<number, Asset>>(new Map());
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly role = computed(() => this.tokens.user()?.role ?? '');
  protected readonly canWrite = computed(() => can('schedule', 'create', this.role()));

  protected readonly formOpen = signal(false);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);

  protected assetId = '';
  protected targetKw = '';
  protected startAt = '';
  protected endAt = '';

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    // forkJoin so the Asset name column never renders before the
    // lookup map is ready. If /assets 403s for the role (e.g. some
    // operators), we degrade to showing asset ID without erroring.
    forkJoin({
      schedules: this.svc.listSchedules(),
      assets: this.assetSvc.list().pipe(catchError(() => of([] as Asset[]))),
    }).subscribe({
      next: ({ schedules, assets }) => {
        this.assets.set(assets ?? []);
        const map = new Map<number, Asset>();
        for (const a of assets ?? []) map.set(assetId(a), a);
        this.assetById.set(map);
        this.rows.set(schedules ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Failed to load schedules.'));
        this.loading.set(false);
      },
    });
  }

  assetLabel(scheduleAssetId: number): string {
    const a = this.assetById().get(scheduleAssetId);
    if (!a) return `Asset #${scheduleAssetId}`;
    return assetNameWithType(a);
  }

  openAdd(): void {
    this.assetId = '';
    this.targetKw = '';
    this.startAt = '';
    this.endAt = '';
    this.formError.set(null);
    this.formOpen.set(true);
  }

  cancelForm(): void { this.formOpen.set(false); }

  submit(): void {
    const aidNum = Number(this.assetId);
    const kwNum = Number(this.targetKw);
    if (!Number.isFinite(aidNum) || aidNum <= 0) { this.formError.set('Asset is required.'); return; }
    if (!Number.isFinite(kwNum) || kwNum <= 0) { this.formError.set('Scheduled output must be > 0.'); return; }
    if (!this.startAt || !this.endAt) { this.formError.set('Start and end are required.'); return; }
    if (this.startAt >= this.endAt) { this.formError.set('Start must be before end.'); return; }

    const user = this.tokens.getUser();
    const body: ScheduleRequest = {
      assetId: aidNum,
      startAt: this.toIso(this.startAt),
      endAt: this.toIso(this.endAt),
      targetKw: kwNum,
      createdBy: user?.username || user?.name || 'unknown',
    };
    this.submitting.set(true);
    this.formError.set(null);
    this.svc.createSchedule(body).subscribe({
      next: () => {
        this.submitting.set(false);
        this.formOpen.set(false);
        this.load();
      },
      error: (err) => {
        this.formError.set(extractErrorMessage(err, 'Save failed.'));
        this.submitting.set(false);
      },
    });
  }

  cancelSchedule(s: GenerationSchedule): void {
    if (!confirm(`Cancel schedule #${s.scheduleId}?`)) return;
    this.svc.cancelSchedule(s.scheduleId).subscribe({
      next: () => this.load(),
      error: (err) => this.error.set(extractErrorMessage(err, 'Cancel failed.')),
    });
  }

  private toIso(localDt: string): string {
    return localDt.length === 16 ? `${localDt}:00` : localDt;
  }

  protected readonly aId = assetId;
  protected readonly aName = assetName;
  protected readonly aType = assetType;
  protected readonly aLabel = assetNameWithType;
}
