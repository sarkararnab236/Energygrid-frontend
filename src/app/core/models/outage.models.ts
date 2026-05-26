export type OutageSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type OutageStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type IncidentStatus = 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'DONE';

export interface Outage {
  id: number;
  affectedAssetsJSON: string;
  reportedAt: string;
  /** Stamped server-side when status flips to RESOLVED. Used by the
   *  Reports MTTR calculation; null while the outage is open. */
  resolvedAt?: string | null;
  severity: OutageSeverity | string;
  reportedBy: number;
  status: OutageStatus | string;
}

export interface OutageRequest {
  affectedAssets: string[];
  severity: OutageSeverity;
  reportedBy: number;
  status: OutageStatus;
}

export interface IncidentTask {
  id: number;
  outageId: number;
  assignedTo: number;
  assignedAt: string;
  completedAt: string | null;
  evidenceURI: string;
  status: IncidentStatus | string;
}

export interface IncidentTaskRequest {
  outageId: number;
  assignedTo: number;
  evidenceURI: string;
  status: IncidentStatus;
}
