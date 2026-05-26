import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  WorkOrder,
  WorkOrderRequest,
  MaintenanceEvidence,
  EvidenceUploadRequest,
} from '../models/workorder.models';

/**
 * Server response from POST /api/upload — a real file URL the client can
 * persist on an Evidence record (no more base64 in the DB).
 */
export interface UploadResponse {
  fileUrl: string;
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
}

@Injectable({ providedIn: 'root' })
export class WorkOrderService {
  private readonly http = inject(HttpClient);
  private readonly orders = `${environment.apiUrl}/api/work-orders`;
  private readonly evidence = `${environment.apiUrl}/api/evidence`;
  private readonly upload = `${environment.apiUrl}/api/upload`;

  list(): Observable<WorkOrder[]> {
    return this.http.get<WorkOrder[]>(this.orders);
  }

  get(id: number): Observable<WorkOrder> {
    return this.http.get<WorkOrder>(`${this.orders}/${id}`);
  }

  create(body: WorkOrderRequest): Observable<WorkOrder> {
    return this.http.post<WorkOrder>(this.orders, body);
  }

  update(id: number, body: WorkOrderRequest): Observable<WorkOrder> {
    return this.http.put<WorkOrder>(`${this.orders}/${id}`, body);
  }

  delete(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.orders}/${id}`);
  }

  /** PATCH a work order's lifecycle status. Backend accepts OPEN /
   *  IN_PROGRESS / COMPLETED / CANCELLED. */
  updateStatus(id: number, status: string): Observable<WorkOrder> {
    const params = new HttpParams().set('status', status);
    return this.http.patch<WorkOrder>(`${this.orders}/${id}/status`, null, { params });
  }

  assign(id: number, technicianId: number, technicianName?: string | null): Observable<WorkOrder> {
    // Pass the picker-selected name through so the workorder-service can
    // cache it on the auto-created Technician row (instead of falling
    // back to "Technician 42"). The backend ignores the param when blank.
    let params = new HttpParams().set('technicianId', technicianId);
    if (technicianName && technicianName.trim()) {
      params = params.set('technicianName', technicianName.trim());
    }
    // Silent-errors header so the global interceptor doesn't fire a
    // toast on top of the inline form-error display. Stale backend
    // builds reject unknown technician ids with "Technician not found
    // with id: N" — caller surfaces that message inline once.
    const headers = new HttpHeaders({ 'X-Eg-Silent-Errors': '1' });
    return this.http.put<WorkOrder>(`${this.orders}/${id}/assign`, null, { params, headers });
  }

  /**
   * Multipart upload — sends the raw file to the server and gets back a
   * `/api/upload/{filename}` URL plus a SHA-256. Callers persist that URL on
   * the evidence record via uploadEvidence(). Replaces the old base64 flow.
   */
  uploadFile(file: File): Observable<UploadResponse> {
    const fd = new FormData();
    fd.append('file', file, file.name);
    return this.http.post<UploadResponse>(this.upload, fd);
  }

  uploadEvidence(body: EvidenceUploadRequest): Observable<MaintenanceEvidence> {
    return this.http.post<MaintenanceEvidence>(this.evidence, body);
  }

  getEvidence(id: number): Observable<MaintenanceEvidence> {
    return this.http.get<MaintenanceEvidence>(`${this.evidence}/${id}`);
  }

  updateEvidence(id: number, body: EvidenceUploadRequest): Observable<MaintenanceEvidence> {
    return this.http.put<MaintenanceEvidence>(`${this.evidence}/${id}`, body);
  }

  deleteEvidence(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.evidence}/${id}`);
  }
}
