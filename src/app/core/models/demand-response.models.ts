/**
 * Demand Response models — mirror the JPA entities + DTOs exactly so
 * the field names line up with the JSON the backend returns.
 *
 *   demand-response-service (gateway prefix: /api/demand-response)
 *     - EventController         → /events
 *     - ParticipationController → /participation
 *     - ProgramController       → /programs
 *
 *   demand-response-service exposes /api/audit/dr for audit logs;
 *   that is federated by AuditService alongside the other services.
 */

export type DREventStatus = 'SCHEDULED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export type DRProgramType =
  | 'PEAK_SHAVING'
  | 'LOAD_SHIFTING'
  | 'EMERGENCY_DR'
  | 'PRICE_BASED';

export type DRProgramStatus = 'DRAFT' | 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export type DRParticipationStatus =
  | 'REGISTERED'
  | 'REPORTED'
  | 'VERIFIED'
  | 'OPTED_OUT';

export interface DRProgram {
  programId: number;
  name: string;
  type: DRProgramType | string;
  status: DRProgramStatus | string;
  enrollmentCriteriaJson?: unknown;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DRProgramRequest {
  name: string;
  type: DRProgramType;
  /** Backend column is `json`; we serialize an object and let Spring
   *  Jackson hand it through to the JSON column. Most users will
   *  enter free text — we wrap their string into { note: text }. */
  enrollmentCriteriaJson: Record<string, unknown>;
}

export interface DREvent {
  eventId: number;
  eventName: string;
  programId: number;
  startAt: string;
  endAt: string;
  targetReductionKW: number;
  status: DREventStatus | string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DREventRequest {
  eventName: string;
  programId: number;
  startAt: string;
  endAt: string;
  targetReductionKW: number;
}

export interface DRParticipation {
  participationId: number;
  eventId: number;
  participantEmail: string;
  reportedReductionKW?: number | null;
  verifiedAt?: string | null;
  status: DRParticipationStatus | string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DRParticipationRequest {
  eventId: number;
}

export interface DRReportReductionRequest {
  reportedReductionKW: number;
}

export interface DREventStatusResponse {
  id: number;
  status: DREventStatus | string;
}
