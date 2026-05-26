import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AdminUser } from '../models/auth.models';

/**
 * Identity-service admin endpoints. Notes:
 * - There is no PATCH for arbitrary status — the backend exposes
 *   approve / soft-delete / restore as explicit actions.
 * - softDelete is the only "reject" / "deactivate" we can perform.
 */
@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api/admin/users`;

  list(): Observable<AdminUser[]> {
    return this.http.get<AdminUser[]>(this.base);
  }

  me(): Observable<AdminUser> {
    return this.http.get<AdminUser>(`${this.base}/me`);
  }

  get(id: number): Observable<AdminUser> {
    return this.http.get<AdminUser>(`${this.base}/${id}`);
  }

  pending(): Observable<AdminUser[]> {
    return this.http.get<AdminUser[]>(`${this.base}/pending`);
  }

  /** Approve a PENDING user (status → ACTIVE). */
  approve(id: number): Observable<unknown> {
    return this.http.put(`${this.base}/${id}/approve`, {});
  }

  /** Soft-delete a user (flips status → INACTIVE + deleted=true). Used
   *  for both Reject (pending) and Deactivate (active). */
  softDelete(id: number): Observable<unknown> {
    return this.http.delete(`${this.base}/${id}`);
  }

  /** Restore a previously soft-deleted user. */
  restore(id: number): Observable<unknown> {
    return this.http.put(`${this.base}/${id}/restore`, {});
  }
}
