import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { DemandResponseService } from '../../core/services/demand-response.service';
import { TokenService } from '../../core/services/token.service';
import {
  DREvent,
  DREventRequest,
  DREventStatus,
  DRParticipation,
  DRProgram,
  DRProgramRequest,
  DRProgramStatus,
  DRProgramType,
} from '../../core/models/demand-response.models';
import { extractErrorMessage } from '../../core/utils/error-message';
import { can } from '../../core/utils/permissions';

/**
 * Demand Response — single page with three sections.
 *
 *   Programs (POST /create, GET /)
 *   Events   (POST /create, GET /, PATCH /{id}/activate|complete|cancel)
 *   Participations per event (POST /join, GET /event/{eventId},
 *                             PATCH /{id}/report|verify|opt-out)
 *
 * Backend has NO general edit or delete for any of the three. The
 * lifecycle is driven entirely by the PATCH actions.
 *
 * Role rules taken straight from @PreAuthorize:
 *   - GET /events, POST /events/create, PATCH event actions     → isAuthenticated()
 *   - POST /programs/create, GET /programs                       → isAuthenticated()
 *   - POST /participation/join, PATCH /report, /opt-out         → ADMIN, OPERATOR, PRODUCER, CUSTOMER
 *   - PATCH /participation/{id}/verify                          → ADMIN, OPERATOR
 *   - GET  /participation/event/{eventId}                       → ADMIN, OPERATOR, AUDITOR
 *
 * For UI clarity we apply tighter restrictions on top of these where
 * appropriate (e.g. CUSTOMER doesn't get Activate/Cancel buttons).
 */
type EventFormMode = 'closed' | 'add';
type ProgramFormMode = 'closed' | 'add';

interface ParticipationVm {
  loading: boolean;
  error: string | null;
  rows: DRParticipation[];
  expanded: boolean;
  reductionInput: Record<number, string>;
}

@Component({
  selector: 'app-demand-response',
  imports: [CommonModule, FormsModule],
  templateUrl: './demand-response.component.html',
  styleUrl: './demand-response.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DemandResponseComponent implements OnInit {
  private readonly svc = inject(DemandResponseService);
  private readonly tokens = inject(TokenService);

  protected readonly events = signal<DREvent[]>([]);
  protected readonly programs = signal<DRProgram[]>([]);
  protected readonly programById = signal<Map<number, DRProgram>>(new Map());
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly role = computed(() => (this.tokens.user()?.role ?? '').toUpperCase());
  protected readonly canWriteEvent    = computed(() => can('demandResponseEvent', 'create', this.role()));
  protected readonly canWriteProgram  = computed(() => can('demandResponseProgram', 'create', this.role()));
  protected readonly canVerify        = computed(() => can('demandResponseEvent', 'edit', this.role()));
  protected readonly canSeeParticipants = computed(() => can('demandResponseParticipation', 'view', this.role()));
  protected readonly canJoin = computed(() => can('demandResponseParticipation', 'create', this.role()));

  // --- Event form ---
  protected readonly eventMode = signal<EventFormMode>('closed');
  protected readonly eventSubmitting = signal(false);
  protected readonly eventFormError = signal<string | null>(null);
  protected ev_eventName = '';
  protected ev_programId = '';
  protected ev_startAt = '';
  protected ev_endAt = '';
  protected ev_targetReductionKW = '';

  // --- Program form ---
  protected readonly programMode = signal<ProgramFormMode>('closed');
  protected readonly programSubmitting = signal(false);
  protected readonly programFormError = signal<string | null>(null);
  protected pg_name = '';
  protected pg_type: DRProgramType = 'PEAK_SHAVING';
  protected pg_note = '';

  // --- Per-event participation state ---
  protected readonly participations = signal<Map<number, ParticipationVm>>(new Map());

  // --- Inline confirm state (one event id at a time) ---
  protected readonly confirmCancelFor = signal<number | null>(null);

  // --- Per-row transient action feedback ---
  protected readonly rowMsg = signal<Map<number, { text: string; tone: 'ok' | 'err' }>>(new Map());

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      events: this.svc.listEvents(),
      programs: this.svc.listPrograms().pipe(catchError(() => of([] as DRProgram[]))),
    }).subscribe({
      next: ({ events, programs }) => {
        this.programs.set(programs ?? []);
        const map = new Map<number, DRProgram>();
        for (const p of programs ?? []) map.set(p.programId, p);
        this.programById.set(map);
        // Sort events newest first by createdAt → startAt fallback
        const sorted = [...(events ?? [])].sort((a, b) => {
          const at = Date.parse(a.createdAt || a.startAt) || 0;
          const bt = Date.parse(b.createdAt || b.startAt) || 0;
          return bt - at;
        });
        this.events.set(sorted);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Failed to load Demand Response data.'));
        this.loading.set(false);
      },
    });
  }

  // ---------- Formatting helpers ----------
  formatTime(raw: string | null | undefined): string {
    if (!raw) return '—';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '—';
    const date = d.toLocaleDateString('en-CA');
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return `${date}  ${time}`;
  }

  programNameFor(programId: number): string {
    const p = this.programById().get(programId);
    if (!p) return `Program #${programId}`;
    return `${p.name} — ${p.type}`;
  }

  statusPill(status: string): string {
    switch ((status || '').toUpperCase()) {
      case 'ACTIVE':    return 'pill active';
      case 'SCHEDULED': return 'pill scheduled';
      case 'COMPLETED': return 'pill inactive';
      case 'CANCELLED': return 'pill rejected';
      default:          return 'pill muted-pill';
    }
  }

  participationPill(status: string): string {
    switch ((status || '').toUpperCase()) {
      case 'VERIFIED':  return 'pill active';
      case 'REPORTED':  return 'pill pending';
      case 'OPTED_OUT': return 'pill rejected';
      case 'REGISTERED': return 'pill scheduled';
      default:           return 'pill muted-pill';
    }
  }

  // ---------- Event form ----------
  openAddEvent(): void {
    this.ev_eventName = '';
    this.ev_programId = this.programs()[0]?.programId
      ? String(this.programs()[0].programId)
      : '';
    this.ev_startAt = '';
    this.ev_endAt = '';
    this.ev_targetReductionKW = '';
    this.eventFormError.set(null);
    this.eventMode.set('add');
  }

  cancelEventForm(): void { this.eventMode.set('closed'); }

  submitEvent(): void {
    this.eventFormError.set(null);
    const programId = Number(this.ev_programId);
    const target = Number(this.ev_targetReductionKW);
    if (!this.ev_eventName.trim() || this.ev_eventName.trim().length < 3) {
      this.eventFormError.set('Event name must be at least 3 characters.');
      return;
    }
    if (!Number.isFinite(programId) || programId <= 0) {
      this.eventFormError.set('Program is required.');
      return;
    }
    if (!this.ev_startAt || !this.ev_endAt) {
      this.eventFormError.set('Start and end times are required.');
      return;
    }
    if (this.ev_startAt >= this.ev_endAt) {
      this.eventFormError.set('End time must be after start time.');
      return;
    }
    if (Date.parse(this.ev_startAt) < Date.now() - 60_000) {
      this.eventFormError.set('Start time must not be in the past.');
      return;
    }
    if (!Number.isFinite(target) || target <= 0) {
      this.eventFormError.set('Target reduction must be > 0 kW.');
      return;
    }

    const body: DREventRequest = {
      eventName: this.ev_eventName.trim(),
      programId,
      startAt: this.toIso(this.ev_startAt),
      endAt: this.toIso(this.ev_endAt),
      targetReductionKW: target,
    };
    this.eventSubmitting.set(true);
    this.svc.createEvent(body).subscribe({
      next: () => {
        this.eventSubmitting.set(false);
        this.eventMode.set('closed');
        this.load();
      },
      error: (err) => {
        this.eventFormError.set(extractErrorMessage(err, 'Save failed.'));
        this.eventSubmitting.set(false);
      },
    });
  }

  private toIso(localDt: string): string {
    return localDt.length === 16 ? `${localDt}:00` : localDt;
  }

  // ---------- Program form ----------
  openAddProgram(): void {
    this.pg_name = '';
    this.pg_type = 'PEAK_SHAVING';
    this.pg_note = '';
    this.programFormError.set(null);
    this.programMode.set('add');
  }
  cancelProgramForm(): void { this.programMode.set('closed'); }

  submitProgram(): void {
    this.programFormError.set(null);
    if (!this.pg_name.trim() || this.pg_name.trim().length < 3) {
      this.programFormError.set('Program name must be at least 3 characters.');
      return;
    }
    // enrollmentCriteriaJson is nullable=false in the entity. We wrap
    // the optional free-text note into a JSON object so we always
    // send a non-empty value.
    const criteria = this.pg_note.trim()
      ? { note: this.pg_note.trim() }
      : {};
    const body: DRProgramRequest = {
      name: this.pg_name.trim(),
      type: this.pg_type,
      enrollmentCriteriaJson: criteria,
    };
    this.programSubmitting.set(true);
    this.svc.createProgram(body).subscribe({
      next: () => {
        this.programSubmitting.set(false);
        this.programMode.set('closed');
        this.load();
      },
      error: (err) => {
        this.programFormError.set(extractErrorMessage(err, 'Save failed.'));
        this.programSubmitting.set(false);
      },
    });
  }

  // ---------- Event lifecycle ----------
  activate(e: DREvent): void {
    this.runAction(e.eventId, this.svc.activateEvent(e.eventId), 'Event activated.', (next) => {
      this.patchEventStatus(e.eventId, next.status as DREventStatus);
    });
  }

  complete(e: DREvent): void {
    this.runAction(e.eventId, this.svc.completeEvent(e.eventId), 'Event completed.', (next) => {
      this.patchEventStatus(e.eventId, next.status as DREventStatus);
    });
  }

  askCancel(e: DREvent): void { this.confirmCancelFor.set(e.eventId); }
  abortCancel(): void { this.confirmCancelFor.set(null); }

  confirmCancel(e: DREvent): void {
    this.confirmCancelFor.set(null);
    this.runAction(e.eventId, this.svc.cancelEvent(e.eventId), 'Event cancelled.', (next) => {
      this.patchEventStatus(e.eventId, next.status as DREventStatus);
    });
  }

  private patchEventStatus(eventId: number, status: DREventStatus): void {
    this.events.update((list) => list.map((e) => e.eventId === eventId ? { ...e, status } : e));
  }

  private runAction<T>(
    eventId: number,
    obs: import('rxjs').Observable<T>,
    okMsg: string,
    apply: (resp: T) => void,
  ): void {
    obs.subscribe({
      next: (resp) => {
        apply(resp);
        this.flashMsg(eventId, okMsg, 'ok');
      },
      error: (err) => {
        this.flashMsg(eventId, extractErrorMessage(err, 'Action failed.'), 'err');
      },
    });
  }

  private flashMsg(eventId: number, text: string, tone: 'ok' | 'err'): void {
    this.rowMsg.update((m) => {
      const next = new Map(m);
      next.set(eventId, { text, tone });
      return next;
    });
    setTimeout(() => {
      this.rowMsg.update((m) => {
        if (!m.has(eventId)) return m;
        const n = new Map(m);
        n.delete(eventId);
        return n;
      });
    }, 3000);
  }
  msgFor(eventId: number): { text: string; tone: 'ok' | 'err' } | null {
    return this.rowMsg().get(eventId) ?? null;
  }

  isActiveBtn(e: DREvent): boolean {
    return ['SCHEDULED'].includes((e.status || '').toUpperCase());
  }
  isCompleteBtn(e: DREvent): boolean {
    return ['ACTIVE'].includes((e.status || '').toUpperCase());
  }
  isCancelBtn(e: DREvent): boolean {
    return ['SCHEDULED', 'ACTIVE'].includes((e.status || '').toUpperCase());
  }

  // ---------- Participations ----------
  toggleParticipations(e: DREvent): void {
    if (!this.canSeeParticipants()) return;
    const cur = this.participations().get(e.eventId);
    if (cur?.expanded) {
      this.participations.update((m) => {
        const next = new Map(m);
        next.set(e.eventId, { ...cur, expanded: false });
        return next;
      });
      return;
    }
    // Lazy-load the first time it's opened.
    if (!cur) {
      this.participations.update((m) => {
        const next = new Map(m);
        next.set(e.eventId, { loading: true, error: null, rows: [], expanded: true, reductionInput: {} });
        return next;
      });
      this.svc.listParticipationsForEvent(e.eventId).subscribe({
        next: (rows) => {
          this.participations.update((m) => {
            const next = new Map(m);
            const vm = next.get(e.eventId) ?? { loading: false, error: null, rows: [], expanded: true, reductionInput: {} };
            next.set(e.eventId, { ...vm, loading: false, rows: rows ?? [] });
            return next;
          });
        },
        error: (err) => {
          this.participations.update((m) => {
            const next = new Map(m);
            const vm = next.get(e.eventId) ?? { loading: false, error: null, rows: [], expanded: true, reductionInput: {} };
            next.set(e.eventId, { ...vm, loading: false, error: extractErrorMessage(err, 'Failed to load participants.') });
            return next;
          });
        },
      });
      return;
    }
    // Already loaded — just re-expand.
    this.participations.update((m) => {
      const next = new Map(m);
      next.set(e.eventId, { ...cur, expanded: true });
      return next;
    });
  }
  partsFor(eventId: number): ParticipationVm | null {
    return this.participations().get(eventId) ?? null;
  }

  joinEvent(e: DREvent): void {
    this.svc.join({ eventId: e.eventId }).subscribe({
      next: (p) => {
        this.upsertParticipation(e.eventId, p);
        this.flashMsg(e.eventId, 'Joined event.', 'ok');
      },
      error: (err) => this.flashMsg(e.eventId, extractErrorMessage(err, 'Join failed.'), 'err'),
    });
  }

  reportReduction(e: DREvent, p: DRParticipation): void {
    const vm = this.participations().get(e.eventId);
    const raw = vm?.reductionInput[p.participationId] ?? '';
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) {
      this.flashMsg(e.eventId, 'Reported reduction must be > 0.', 'err');
      return;
    }
    this.svc.reportReduction(p.participationId, { reportedReductionKW: n }).subscribe({
      next: (updated) => this.upsertParticipation(e.eventId, updated),
      error: (err) => this.flashMsg(e.eventId, extractErrorMessage(err, 'Report failed.'), 'err'),
    });
  }

  verifyParticipation(e: DREvent, p: DRParticipation): void {
    this.svc.verify(p.participationId).subscribe({
      next: (updated) => this.upsertParticipation(e.eventId, updated),
      error: (err) => this.flashMsg(e.eventId, extractErrorMessage(err, 'Verify failed.'), 'err'),
    });
  }

  optOut(e: DREvent, p: DRParticipation): void {
    this.svc.optOut(p.participationId).subscribe({
      next: (updated) => this.upsertParticipation(e.eventId, updated),
      error: (err) => this.flashMsg(e.eventId, extractErrorMessage(err, 'Opt-out failed.'), 'err'),
    });
  }

  private upsertParticipation(eventId: number, p: DRParticipation): void {
    this.participations.update((m) => {
      const next = new Map(m);
      const vm = next.get(eventId) ?? { loading: false, error: null, rows: [], expanded: true, reductionInput: {} };
      const existing = vm.rows.findIndex((r) => r.participationId === p.participationId);
      const rows = existing >= 0
        ? vm.rows.map((r, i) => i === existing ? p : r)
        : [...vm.rows, p];
      next.set(eventId, { ...vm, rows });
      return next;
    });
  }
}
