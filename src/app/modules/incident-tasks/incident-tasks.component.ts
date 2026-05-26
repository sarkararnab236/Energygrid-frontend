import { ChangeDetectionStrategy, Component, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { OutageService } from '../../core/services/outage.service';
import { AssetService } from '../../core/services/asset.service';
import { WorkOrderService } from '../../core/services/workorder.service';
import { TokenService } from '../../core/services/token.service';
import { IncidentTask, IncidentTaskRequest, IncidentStatus, Outage } from '../../core/models/outage.models';
import { Asset, assetId, assetName, assetType } from '../../core/models/asset.models';
import { extractErrorMessage } from '../../core/utils/error-message';
import { can } from '../../core/utils/permissions';

type Mode = 'closed' | 'add' | 'edit';

interface RowVm extends IncidentTask {
  outageAsset: string;
}

/**
 * Incident Tasks page.
 *
 * Backend reality (outage-service /api/incident-tasks):
 *  - POST                  → create with { outageId, assignedTo, evidenceURI, status }
 *  - GET                   → list all
 *  - PUT /{id}/status      → status change (ASSIGNED|IN_PROGRESS|COMPLETED)
 *  - PUT /{id}/evidence    → swap evidence URL
 *  - NO DELETE, NO general PUT
 *  - Entity has no title/description/priority/createdAt fields.
 *
 * Evidence upload uses workorder-service's POST /api/upload (multipart)
 * which returns { fileUrl, ... }; we persist that URL on the task.
 */
@Component({
  selector: 'app-incident-tasks',
  imports: [CommonModule, FormsModule, DatePipe],
  templateUrl: './incident-tasks.component.html',
  styleUrl: './incident-tasks.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IncidentTasksComponent implements OnInit {
  private readonly outageSvc = inject(OutageService);
  private readonly assetSvc = inject(AssetService);
  private readonly woSvc = inject(WorkOrderService);
  private readonly tokens = inject(TokenService);

  protected readonly rows = signal<RowVm[]>([]);
  protected readonly outages = signal<Outage[]>([]);
  protected readonly assets = signal<Asset[]>([]);
  protected readonly outageById = signal<Map<number, Outage>>(new Map());
  protected readonly assetById = signal<Map<number, Asset>>(new Map());
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly role = computed(() => this.tokens.user()?.role ?? '');
  protected readonly canWrite = computed(() => can('incidentTask', 'create', this.role()));

  protected readonly mode = signal<Mode>('closed');
  protected readonly editingId = signal<number | null>(null);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly evidenceWarning = signal<string | null>(null);

  // Form state
  protected outageId = '';
  protected assignedTo = '';
  protected status: IncidentStatus = 'ASSIGNED' as IncidentStatus;
  protected currentEvidenceUri = '';
  protected pendingFile: File | null = null;
  protected previewUrl: string | null = null;

  // Per-row evidence-upload state. We keep a single hidden file input
  // and remember which row triggered it via activeUploadRowId. The
  // other signals drive the inline "Uploading… / ✓ Uploaded / failed"
  // indicators in the Evidence cell.
  //
  // Endpoint contract — confirmed in IncidentTaskController.java:
  //   PUT /api/incident-tasks/{id}/evidence?evidenceURI=<string>
  //   @PreAuthorize hasAnyRole('ADMIN','OPERATOR','TECHNICIAN')
  // The file itself is first POSTed to workorder-service's
  //   POST /api/upload (multipart) → { fileUrl, ... }
  // and that fileUrl is what we send as evidenceURI.
  @ViewChild('rowFileInput') private rowFileInput?: ElementRef<HTMLInputElement>;
  protected readonly activeUploadRowId = signal<number | null>(null);
  protected readonly uploadingId = signal<number | null>(null);
  protected readonly justUploadedId = signal<number | null>(null);
  protected readonly uploadErrorByRow = signal<Map<number, string>>(new Map());

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      tasks:   this.outageSvc.listIncidents(),
      outages: this.outageSvc.listOutages().pipe(catchError(() => of([] as Outage[]))),
      assets:  this.assetSvc.list().pipe(catchError(() => of([] as Asset[]))),
    }).subscribe({
      next: ({ tasks, outages, assets }) => {
        this.outages.set(outages ?? []);
        this.assets.set(assets ?? []);
        const oMap = new Map<number, Outage>();
        for (const o of outages ?? []) oMap.set(o.id, o);
        this.outageById.set(oMap);
        const aMap = new Map<number, Asset>();
        for (const a of assets ?? []) aMap.set(assetId(a), a);
        this.assetById.set(aMap);
        const vm: RowVm[] = (tasks ?? []).map((t) => ({
          ...t,
          outageAsset: this.outageAssetLabel(t.outageId),
        }));
        this.rows.set(vm);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Failed to load incident tasks.'));
        this.loading.set(false);
      },
    });
  }

  private outageAssetLabel(outageId: number): string {
    const o = this.outageById().get(outageId);
    if (!o) return '—';
    const ids = this.parseAssetIds(o.affectedAssetsJSON);
    if (ids.length === 0) return '—';
    const a = this.assetById().get(ids[0]);
    if (!a) return `Asset #${ids[0]}`;
    return assetName(a) || `${assetType(a) || 'Asset'} #${ids[0]}`;
  }

  private parseAssetIds(raw: string | null | undefined): number[] {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(Number).filter(Number.isFinite);
      return [];
    } catch { return []; }
  }

  outageDisplay(o: Outage): string {
    const label = this.outageAssetLabelFor(o);
    return `Outage #${o.id} — ${label}`;
  }
  private outageAssetLabelFor(o: Outage): string {
    const ids = this.parseAssetIds(o.affectedAssetsJSON);
    if (ids.length === 0) return 'unassigned asset';
    const a = this.assetById().get(ids[0]);
    return a ? (assetName(a) || `${assetType(a) || 'Asset'} #${ids[0]}`) : `Asset #${ids[0]}`;
  }

  openAdd(): void {
    this.resetForm();
    this.mode.set('add');
  }

  openEdit(t: RowVm): void {
    this.outageId = String(t.outageId);
    this.assignedTo = String(t.assignedTo);
    this.status = (t.status as IncidentStatus) || ('ASSIGNED' as IncidentStatus);
    this.currentEvidenceUri = t.evidenceURI || '';
    this.previewUrl = this.currentEvidenceUri && this.currentEvidenceUri.match(/\.(jpe?g|png|gif|webp)$/i)
      ? this.currentEvidenceUri
      : null;
    this.pendingFile = null;
    this.editingId.set(t.id);
    this.formError.set(null);
    this.evidenceWarning.set(null);
    this.mode.set('edit');
  }

  cancel(): void {
    this.mode.set('closed');
    this.resetForm();
  }

  onFilePicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    this.pendingFile = f;
    if (this.previewUrl && this.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(this.previewUrl);
    }
    this.previewUrl = f.type.startsWith('image/') ? URL.createObjectURL(f) : null;
  }

  submit(): void {
    this.formError.set(null);
    this.evidenceWarning.set(null);
    const outageNum = Number(this.outageId);
    const assigneeNum = Number(this.assignedTo);
    if (!Number.isFinite(outageNum) || outageNum <= 0) { this.formError.set('Outage is required.'); return; }
    if (!Number.isFinite(assigneeNum) || assigneeNum <= 0) { this.formError.set('Assigned To (user id) is required.'); return; }

    this.submitting.set(true);

    // Step 1 (optional): upload the new evidence file if the user picked one.
    const proceedWithUri = (uri: string) => {
      if (this.mode() === 'edit' && this.editingId() !== null) {
        // Status + evidence are the only mutations backend exposes.
        this.outageSvc.updateIncidentStatus(this.editingId()!, this.status).subscribe({
          next: () => {
            if (uri && uri !== (this.currentEvidenceUri || '')) {
              this.outageSvc.updateIncidentEvidence(this.editingId()!, uri).subscribe({
                next: () => this.finish(),
                error: (err) => {
                  this.formError.set(extractErrorMessage(err, 'Evidence update failed.'));
                  this.submitting.set(false);
                },
              });
            } else {
              this.finish();
            }
          },
          error: (err) => {
            this.formError.set(extractErrorMessage(err, 'Status update failed.'));
            this.submitting.set(false);
          },
        });
        return;
      }

      // Create flow — backend requires a non-blank evidenceURI.
      const body: IncidentTaskRequest = {
        outageId: outageNum,
        assignedTo: assigneeNum,
        evidenceURI: uri,
        status: this.status,
      };
      this.outageSvc.createIncident(body).subscribe({
        next: () => this.finish(),
        error: (err) => {
          this.formError.set(extractErrorMessage(err, 'Create failed.'));
          this.submitting.set(false);
        },
      });
    };

    if (this.pendingFile) {
      this.woSvc.uploadFile(this.pendingFile).subscribe({
        next: (res) => proceedWithUri(res.fileUrl),
        error: (err) => {
          // Evidence upload failed — for an edit, proceed without it so
          // the user's status change still lands. For a create, the
          // backend requires evidenceURI, so we surface and stop.
          if (this.mode() === 'edit') {
            this.evidenceWarning.set('Evidence upload failed — task saved without evidence.');
            proceedWithUri(this.currentEvidenceUri || '');
          } else {
            this.formError.set(extractErrorMessage(err, 'Evidence upload failed.'));
            this.submitting.set(false);
          }
        },
      });
    } else {
      proceedWithUri(this.currentEvidenceUri || 'about:blank');
    }
  }

  private finish(): void {
    this.submitting.set(false);
    this.mode.set('closed');
    this.resetForm();
    this.load();
  }

  /** Whether the current user is allowed to upload evidence for this
   *  row. ADMIN/OPERATOR get blanket access; TECHNICIAN only on tasks
   *  assigned to them; everyone else read-only. */
  canUploadFor(t: RowVm): boolean {
    const r = this.role();
    if (r === 'ADMIN' || r === 'OPERATOR') return true;
    if (r === 'TECHNICIAN') {
      const me = this.tokens.user()?.userId;
      return !!me && Number(t.assignedTo) === me;
    }
    return false;
  }

  /** True when the URI looks like a viewable image — used to decide
   *  whether to render a 40px thumbnail next to the Evidence link. */
  isImageUri(uri: string | null | undefined): boolean {
    if (!uri) return false;
    if (uri.startsWith('data:image/')) return true;
    return /\.(jpe?g|png|gif|webp|bmp|svg)(\?.*)?$/i.test(uri);
  }

  /** Trigger the hidden file input for a given row. */
  startUploadFor(t: RowVm, event: Event): void {
    event.stopPropagation();
    if (!this.canUploadFor(t)) return;
    this.activeUploadRowId.set(t.id);
    // Clear the input value so picking the same file twice re-fires
    // the change event.
    if (this.rowFileInput?.nativeElement) {
      this.rowFileInput.nativeElement.value = '';
      this.rowFileInput.nativeElement.click();
    }
  }

  /** Handles the change event from the hidden per-row file input. */
  onRowFilePicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const rowId = this.activeUploadRowId();
    this.activeUploadRowId.set(null);
    if (!file || rowId == null) return;

    this.clearRowError(rowId);
    this.uploadingId.set(rowId);

    this.woSvc.uploadFile(file).subscribe({
      next: (res) => {
        const uri = res?.fileUrl;
        if (!uri) {
          this.failRow(rowId, 'Upload failed. Try again.');
          return;
        }
        this.outageSvc.updateIncidentEvidence(rowId, uri).subscribe({
          next: () => this.succeedRow(rowId, uri),
          error: () => this.failRow(rowId, 'Upload failed. Try again.'),
        });
      },
      error: () => this.failRow(rowId, 'Upload failed. Try again.'),
    });
  }

  private succeedRow(rowId: number, uri: string): void {
    this.rows.update((list) => list.map((r) =>
      r.id === rowId ? { ...r, evidenceURI: uri } : r,
    ));
    this.uploadingId.set(null);
    this.justUploadedId.set(rowId);
    setTimeout(() => {
      if (this.justUploadedId() === rowId) this.justUploadedId.set(null);
    }, 2000);
  }

  private failRow(rowId: number, msg: string): void {
    this.uploadingId.set(null);
    this.uploadErrorByRow.update((m) => {
      const next = new Map(m);
      next.set(rowId, msg);
      return next;
    });
    setTimeout(() => this.clearRowError(rowId), 4000);
  }

  private clearRowError(rowId: number): void {
    this.uploadErrorByRow.update((m) => {
      if (!m.has(rowId)) return m;
      const next = new Map(m);
      next.delete(rowId);
      return next;
    });
  }

  protected rowError(id: number): string | null {
    return this.uploadErrorByRow().get(id) ?? null;
  }

  private resetForm(): void {
    this.outageId = '';
    this.assignedTo = '';
    this.status = 'ASSIGNED' as IncidentStatus;
    this.currentEvidenceUri = '';
    this.pendingFile = null;
    if (this.previewUrl && this.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(this.previewUrl);
    }
    this.previewUrl = null;
    this.editingId.set(null);
    this.formError.set(null);
    this.evidenceWarning.set(null);
  }
}
