import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { WorkOrderService } from '../../core/services/workorder.service';
import { AssetService } from '../../core/services/asset.service';
import { AdminService } from '../../core/services/admin.service';
import { TokenService } from '../../core/services/token.service';
import { WorkOrder, WorkOrderRequest } from '../../core/models/workorder.models';
import { AdminUser } from '../../core/models/auth.models';
import { Asset, assetId, assetName, assetNameWithType, assetType } from '../../core/models/asset.models';
import { extractErrorMessage } from '../../core/utils/error-message';
import { can } from '../../core/utils/permissions';

type Mode = 'closed' | 'add' | 'edit';

/**
 * Backend reality:
 *  - PUT /api/work-orders/{id} accepts ONLY { assetId, issueDescription, dueDate }
 *    via WorkOrderRequestDTO. Status and technician are NOT in the request body.
 *  - Status:    PATCH /api/work-orders/{id}/status?status=X
 *  - Technician: PUT /api/work-orders/{id}/assign?technicianId=Y&technicianName=Z
 *
 * Technician picker source: identity-service GET /api/admin/users
 * (filtered to role=TECHNICIAN, status=ACTIVE, !deleted). The
 * workorder-service current source auto-upserts a Technician row keyed
 * by the identity-service userId, so any valid TECHNICIAN row from
 * /api/admin/users is a valid technicianId for /assign. Using a dropdown
 * instead of a free-text id input eliminates the "Technician not found
 * with id: N" class of errors entirely.
 */
@Component({
  selector: 'app-work-orders',
  imports: [CommonModule, FormsModule, DatePipe],
  templateUrl: './work-orders.component.html',
  styleUrl: './work-orders.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkOrdersComponent implements OnInit {
  private readonly svc = inject(WorkOrderService);
  private readonly assetSvc = inject(AssetService);
  private readonly adminSvc = inject(AdminService);
  private readonly tokens = inject(TokenService);

  protected readonly rows = signal<WorkOrder[]>([]);
  protected readonly assets = signal<Asset[]>([]);
  protected readonly assetById = signal<Map<number, Asset>>(new Map());
  protected readonly technicians = signal<AdminUser[]>([]);
  protected readonly technicianById = signal<Map<number, AdminUser>>(new Map());
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly role = computed(() => this.tokens.user()?.role ?? '');
  protected readonly canWrite = computed(() => can('workOrder', 'create', this.role()));

  protected readonly mode = signal<Mode>('closed');
  protected readonly editingId = signal<number | null>(null);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);

  // Form state. assignedTechnicianId is the only technician field now —
  // a single dropdown sourced from /api/admin/users replaces the
  // previous free-text id + name pair, so users can't pick an unknown
  // id and the cached name comes from the same row.
  protected assetIdInput = '';
  protected issueDescription = '';
  protected dueDate = '';
  protected status: string = 'OPEN';
  protected assignedTechnicianId = '';

  protected readonly aId = assetId;
  protected readonly aName = assetName;
  protected readonly aType = assetType;
  protected readonly aLabel = assetNameWithType;

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      orders: this.svc.list(),
      assets: this.assetSvc.list().pipe(catchError(() => of([] as Asset[]))),
      users: this.adminSvc.list().pipe(catchError(() => of([] as AdminUser[]))),
    }).subscribe({
      next: ({ orders, assets, users }) => {
        this.assets.set(assets ?? []);
        const aMap = new Map<number, Asset>();
        for (const a of assets ?? []) aMap.set(assetId(a), a);
        this.assetById.set(aMap);

        // Technician picker — admins are intentionally not included;
        // the dropdown only offers users who can actually be assigned
        // field work. Soft-deleted rows are filtered out.
        const techs = (users ?? []).filter((u) =>
          (u.role || '').toUpperCase() === 'TECHNICIAN'
          && (u.status || '').toUpperCase() === 'ACTIVE'
          && !u.deleted,
        );
        this.technicians.set(techs);
        const tMap = new Map<number, AdminUser>();
        for (const t of techs) tMap.set(t.userId, t);
        this.technicianById.set(tMap);

        this.rows.set(orders ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Failed to load work orders.'));
        this.loading.set(false);
      },
    });
  }

  assetLabel(idVal: number): string {
    const a = this.assetById().get(idVal);
    if (!a) return `Asset #${idVal}`;
    return assetNameWithType(a);
  }

  /** Resolve the "Assigned To" display.
   *
   *  Source precedence:
   *    1. The work-order row's nested technician.name (set by the
   *       backend when the technician row in workorder_db has a label).
   *    2. The identity-service user list cross-reference by technician
   *       id — this catches the case where workorder_db only knows the
   *       id but identity has the actual name.
   *    3. Any alternate flat field name the backend may surface.
   *    4. "Unassigned" so the column reads as a real data state rather
   *       than a broken mapping.
   */
  assignedDisplay(w: WorkOrder): string {
    if (w.technician?.name && w.technician.name.trim()) return w.technician.name.trim();

    if (w.technician?.id) {
      const u = this.technicianById().get(w.technician.id);
      if (u?.name) return u.name;
      return `Technician #${w.technician.id}`;
    }

    const any = w as any;
    const candidates: unknown[] = [
      any.assignedTo,
      any.assigned_to,
      any.assignedUser,
      any.assignee,
      any.technicianName,
      any.technician_name,
    ];
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim()) return c.trim();
      if (c && typeof c === 'object') {
        const obj = c as { name?: string; id?: number };
        if (obj.name && obj.name.trim()) return obj.name.trim();
        if (typeof obj.id === 'number') {
          const u = this.technicianById().get(obj.id);
          return u?.name ?? `Technician #${obj.id}`;
        }
      }
    }
    return 'Unassigned';
  }

  openAdd(): void {
    this.resetForm();
    this.mode.set('add');
  }

  openEdit(w: WorkOrder): void {
    this.assetIdInput = String(w.assetId);
    this.issueDescription = w.issueDescription ?? '';
    // Backend DTO has @Future on dueDate, so a stale past date would
    // fail validation the moment we PUT it back. Bump to tomorrow when
    // that happens.
    this.dueDate = WorkOrdersComponent.ensureFutureLocalInput(w.dueDate || '');
    this.status = (w.status as string) || 'OPEN';
    this.assignedTechnicianId = w.technician?.id ? String(w.technician.id) : '';
    this.editingId.set(w.id);
    this.formError.set(null);
    this.mode.set('edit');
  }

  private static ensureFutureLocalInput(raw: string): string {
    const minTs = Date.now() + 60_000;
    let d: Date | null = null;
    if (raw) {
      const parsed = new Date(raw);
      if (!Number.isNaN(parsed.getTime())) d = parsed;
    }
    if (!d || d.getTime() <= minTs) {
      d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
         + `T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  cancel(): void { this.mode.set('closed'); }

  submit(): void {
    const idNum = Number(this.assetIdInput);
    const desc = this.issueDescription.trim();
    if (!Number.isFinite(idNum) || idNum <= 0) { this.formError.set('Asset is required.'); return; }
    if (!desc) { this.formError.set('Description is required.'); return; }
    if (desc.length < 5) { this.formError.set('Description must be at least 5 characters.'); return; }
    if (desc.length > 200) { this.formError.set('Description must be 200 characters or fewer.'); return; }
    if (!this.dueDate) { this.formError.set('Due date is required.'); return; }
    if (Date.parse(this.dueDate) <= Date.now()) {
      this.formError.set('Due date must be in the future.');
      return;
    }

    const body: WorkOrderRequest = {
      assetId: idNum,
      issueDescription: desc,
      dueDate: this.dueDate.length === 16 ? `${this.dueDate}:00` : this.dueDate,
    };

    this.submitting.set(true);
    this.formError.set(null);

    const obs = this.mode() === 'edit' && this.editingId() !== null
      ? this.svc.update(this.editingId()!, body)
      : this.svc.create(body);

    obs.subscribe({
      next: (saved) => this.afterSave(saved),
      error: (err) => {
        this.formError.set(extractErrorMessage(err, 'Save failed.'));
        this.submitting.set(false);
      },
    });
  }

  private afterSave(saved: WorkOrder): void {
    const id = saved?.id ?? this.editingId();
    const techId = Number(this.assignedTechnicianId);
    const wantsAssign = id !== null && Number.isFinite(techId) && techId > 0
      && techId !== (saved?.technician?.id ?? -1);
    const wantsStatus = id !== null && this.status
      && this.status !== (saved?.status ?? '');

    // When we do trigger /assign, also forward the cached name so
    // workorder-service can label its Technician row with the real
    // identity-service name instead of a synthetic "Technician 9".
    const techName = wantsAssign
      ? (this.technicianById().get(techId)?.name ?? null)
      : null;

    const chain = () => {
      if (wantsAssign) {
        this.svc.assign(id!, techId, techName).subscribe({
          next: () => maybeStatus(),
          error: (err) => {
            // The work-order PUT already succeeded; only the /assign
            // follow-up failed. Surface a single clear inline note
            // and refresh the list. The silent-errors header on the
            // /assign call keeps the global toast from firing, so
            // this inline message is the only place the user sees it.
            const backendMsg = extractErrorMessage(err, 'Technician could not be assigned.');
            this.formError.set(
              `Work order saved, but assignment failed: ${backendMsg}. ` +
              `The work-order service may not have this technician registered yet.`,
            );
            this.submitting.set(false);
            this.load();
          },
        });
      } else {
        maybeStatus();
      }
    };

    const maybeStatus = () => {
      if (wantsStatus) {
        this.svc.updateStatus(id!, this.status).subscribe({
          next: () => this.finish(),
          error: (err) => {
            this.formError.set(extractErrorMessage(err, 'Status change failed (work order saved).'));
            this.submitting.set(false);
            this.load();
          },
        });
      } else {
        this.finish();
      }
    };

    chain();
  }

  private finish(): void {
    this.submitting.set(false);
    this.mode.set('closed');
    this.load();
  }

  delete(w: WorkOrder): void {
    if (!confirm(`Delete work order #${w.id}?`)) return;
    this.svc.delete(w.id).subscribe({
      next: () => this.load(),
      error: (err) => this.error.set(extractErrorMessage(err, 'Delete failed.')),
    });
  }

  private resetForm(): void {
    this.assetIdInput = '';
    this.issueDescription = '';
    this.dueDate = '';
    this.status = 'OPEN';
    this.assignedTechnicianId = '';
    this.editingId.set(null);
    this.formError.set(null);
  }
}
