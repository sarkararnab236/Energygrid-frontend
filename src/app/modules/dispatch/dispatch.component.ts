import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { SchedulingService } from '../../core/services/scheduling.service';
import { TokenService } from '../../core/services/token.service';
import { DispatchRecord, DispatchRequest, GenerationSchedule } from '../../core/models/scheduling.models';
import { extractErrorMessage } from '../../core/utils/error-message';
import { can } from '../../core/utils/permissions';

/*
 * DISPATCH BACKEND PERMISSIONS (@PreAuthorize on DispatchController.java):
 *   GET    /api/dispatch              → hasAnyRole('ADMIN','OPERATOR','AUDITOR')
 *   GET    /api/dispatch/{id}         → hasAnyRole('ADMIN','OPERATOR','AUDITOR')
 *   GET    /api/dispatch/schedule/{x} → hasAnyRole('ADMIN','OPERATOR','AUDITOR')
 *   POST   /api/dispatch              → hasAnyRole('ADMIN','OPERATOR')
 *
 *   No PUT, no PATCH, no DELETE — dispatch records are append-only.
 *
 * FRONTEND ENFORCED POLICY (see core/utils/permissions.ts → dispatch):
 *   view   = ADMIN, OPERATOR, AUDITOR
 *   create = ADMIN only  ← tighter than backend by product directive
 *   edit   = none
 *   delete = none
 *
 * The OPERATOR has read access to the dispatch table but does not see
 * the "Add Dispatch" button or form. This is stricter than the backend
 * @PreAuthorize permits — kept this way because only ADMIN should be
 * able to record a dispatch action from this UI.
 */

@Component({
  selector: 'app-dispatch',
  imports: [CommonModule, FormsModule, DatePipe],
  templateUrl: './dispatch.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DispatchComponent implements OnInit {
  private readonly svc = inject(SchedulingService);
  private readonly tokens = inject(TokenService);

  protected readonly rows = signal<DispatchRecord[]>([]);
  protected readonly schedules = signal<GenerationSchedule[]>([]);
  protected readonly scheduleById = signal<Map<number, GenerationSchedule>>(new Map());
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly role = computed(() => this.tokens.user()?.role ?? '');
  /** Source: permissions.ts → dispatch.create. ADMIN-only by product
   *  directive; backend POST would otherwise also accept OPERATOR. */
  protected readonly canWrite = computed(() => can('dispatch', 'create', this.role()));

  protected readonly formOpen = signal(false);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);

  protected scheduleId = '';
  protected actualKw = '';
  protected notes = '';

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      dispatches: this.svc.listDispatches(),
      schedules: this.svc.listSchedules().pipe(catchError(() => of([] as GenerationSchedule[]))),
    }).subscribe({
      next: ({ dispatches, schedules }) => {
        this.schedules.set(schedules ?? []);
        const map = new Map<number, GenerationSchedule>();
        for (const s of schedules ?? []) map.set(s.scheduleId, s);
        this.scheduleById.set(map);
        this.rows.set(dispatches ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Failed to load dispatch records.'));
        this.loading.set(false);
      },
    });
  }

  /** Scheduled kW lookup: prefer the live schedules join, fall back
   *  to the snapshot the dispatch row stored at execute time. */
  scheduledKwFor(d: DispatchRecord): number | string {
    const s = this.scheduleById().get(d.scheduleId);
    if (s && Number.isFinite(s.targetKw)) return s.targetKw;
    if (d.targetKw !== undefined && d.targetKw !== null) return d.targetKw;
    return '—';
  }

  /** Picked-schedule preview for the inline form. */
  protected readonly pickedSchedule = computed(() => {
    const id = Number(this.scheduleId);
    if (!Number.isFinite(id) || id <= 0) return null;
    return this.scheduleById().get(id) ?? null;
  });

  openAdd(): void {
    this.scheduleId = '';
    this.actualKw = '';
    this.notes = '';
    this.formError.set(null);
    this.formOpen.set(true);
  }

  cancelForm(): void { this.formOpen.set(false); }

  submit(): void {
    const schedNum = Number(this.scheduleId);
    const actNum = Number(this.actualKw);
    if (!Number.isFinite(schedNum) || schedNum <= 0) { this.formError.set('Schedule is required.'); return; }
    if (!Number.isFinite(actNum) || actNum < 0) { this.formError.set('Delivered kW must be ≥ 0.'); return; }

    const user = this.tokens.getUser();
    const body: DispatchRequest = {
      scheduleId: schedNum,
      actualKw: actNum,
      executedBy: user?.userId ?? 0,
      executedByName: user?.name,
      executedByUsername: user?.username,
      notes: this.notes || undefined,
    };
    this.submitting.set(true);
    this.formError.set(null);
    this.svc.executeDispatch(body).subscribe({
      next: () => {
        this.submitting.set(false);
        this.formOpen.set(false);
        this.load();
      },
      error: (err) => {
        this.formError.set(extractErrorMessage(err, 'Dispatch failed.'));
        this.submitting.set(false);
      },
    });
  }
}
