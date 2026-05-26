import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AssetService } from '../../core/services/asset.service';
import { TokenService } from '../../core/services/token.service';
import {
  Asset,
  AssetRequest,
  assetCapacity,
  assetDisplayName,
  assetId,
  assetLocation,
  assetName,
  assetStatus,
  assetType,
} from '../../core/models/asset.models';
import { extractErrorMessage } from '../../core/utils/error-message';
import { can } from '../../core/utils/permissions';

type Mode = 'closed' | 'add' | 'edit';

@Component({
  selector: 'app-assets',
  imports: [CommonModule, FormsModule],
  templateUrl: './assets.component.html',
  styleUrl: './assets.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssetsComponent implements OnInit {
  private readonly svc = inject(AssetService);
  private readonly tokens = inject(TokenService);

  protected readonly rows = signal<Asset[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly role = computed(() => this.tokens.user()?.role ?? '');
  /** Granular: separate create/edit/delete so a future policy change
   *  in permissions.ts (e.g. letting PRODUCER create their own assets)
   *  flows through without touching the template. */
  protected readonly canCreate = computed(() => can('asset', 'create', this.role()));
  protected readonly canEdit = computed(() => can('asset', 'edit', this.role()));
  protected readonly canDelete = computed(() => can('asset', 'delete', this.role()));
  /** Backwards-compatible alias used by the template @if blocks. */
  protected readonly canWrite = computed(() => this.canCreate() || this.canEdit() || this.canDelete());

  protected readonly mode = signal<Mode>('closed');
  protected readonly editingId = signal<number | null>(null);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);

  protected name = '';
  protected type: 'Solar' | 'Wind' | 'Hydro' | 'Battery' | 'Meter' = 'Solar';
  protected location = '';
  protected capacityKW = '';
  protected status: 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE' | 'RETIRED' = 'ACTIVE';

  // Expose helpers to the template.
  protected readonly id = assetId;
  protected readonly nameOf = assetName;
  protected readonly displayNameOf = assetDisplayName;
  protected readonly typeOf = assetType;
  protected readonly locationOf = assetLocation;
  protected readonly capacityOf = assetCapacity;
  protected readonly statusOf = assetStatus;

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.svc.list().subscribe({
      next: (rows) => {
        this.rows.set(rows ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Failed to load assets.'));
        this.loading.set(false);
      },
    });
  }

  openAdd(): void {
    this.resetForm();
    this.mode.set('add');
  }

  openEdit(a: Asset): void {
    this.name = assetName(a) || '';
    const t = assetType(a) as typeof this.type;
    this.type = t || 'Solar';
    this.location = assetLocation(a);
    this.capacityKW = String(assetCapacity(a) || '');
    const s = assetStatus(a) as typeof this.status;
    this.status = s || 'ACTIVE';
    this.editingId.set(assetId(a));
    this.formError.set(null);
    this.mode.set('edit');
  }

  cancel(): void {
    this.mode.set('closed');
    this.resetForm();
  }

  submit(): void {
    const capNum = Number(this.capacityKW);
    if (!this.name.trim()) { this.formError.set('Name is required.'); return; }
    if (!this.location.trim()) { this.formError.set('Location is required.'); return; }
    if (!Number.isFinite(capNum) || capNum <= 0) { this.formError.set('Capacity must be greater than zero.'); return; }

    const body: AssetRequest = {
      Name: this.name.trim(),
      Type: this.type,
      Location: this.location.trim(),
      CapacityKW: capNum,
      Status: this.status,
    };
    this.submitting.set(true);
    this.formError.set(null);

    const obs = this.mode() === 'edit' && this.editingId() !== null
      ? this.svc.update(this.editingId()!, body)
      : this.svc.create(body);

    obs.subscribe({
      next: () => {
        this.submitting.set(false);
        this.mode.set('closed');
        this.resetForm();
        this.load();
      },
      error: (err) => {
        this.formError.set(extractErrorMessage(err, 'Save failed.'));
        this.submitting.set(false);
      },
    });
  }

  delete(a: Asset): void {
    const label = assetName(a) || `#${assetId(a)}`;
    if (!confirm(`Delete asset "${label}"? This cannot be undone.`)) return;
    this.svc.delete(assetId(a)).subscribe({
      next: () => this.load(),
      error: (err) => this.error.set(extractErrorMessage(err, 'Delete failed.')),
    });
  }

  private resetForm(): void {
    this.name = '';
    this.type = 'Solar';
    this.location = '';
    this.capacityKW = '';
    this.status = 'ACTIVE';
    this.editingId.set(null);
    this.formError.set(null);
  }
}
