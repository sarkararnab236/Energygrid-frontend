export type ScheduleStatus = 'SCHEDULED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
// Aligned with backend enum DispatchStatus.java. The old "EXECUTED" string
// was a frontend-only label that doesn't match what the API returns.
export type DispatchStatus = 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'MANUAL_OVERRIDE' | 'PENDING';

export interface GenerationSchedule {
  scheduleId: number;
  assetId: number;
  startAt: string;
  endAt: string;
  targetKw: number;
  createdBy: string;
  createdAt: string;
  status: ScheduleStatus | string;
}

export interface ScheduleRequest {
  assetId: number;
  startAt: string;
  endAt: string;
  targetKw: number;
  createdBy: string;
}

export interface DispatchRecord {
  dispatchId: number;
  scheduleId: number;
  executedAt: string;
  executedBy: number;
  /** Denormalised on the server at execute time. May be missing on older rows. */
  executedByName?: string;
  executedByUsername?: string;
  actualKw: number;
  /** Snapshot of the schedule's targetKw at execute time. */
  targetKw?: number;
  status: DispatchStatus | string;
  notes: string;
}

export interface DispatchRequest {
  scheduleId: number;
  actualKw: number;
  executedBy: number;
  executedByName?: string;
  executedByUsername?: string;
  notes?: string;
}
