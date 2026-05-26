import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { AuditLogEntry } from '../models/auth.models';

/**
 * Audit logs are scattered across every microservice — each one owns
 * its own audit_logs table and exposes its history under a different
 * path. There is no single backend "all audits" endpoint, so the
 * frontend federates the calls and merges + sorts the result.
 *
 * Endpoint shapes:
 *   identity-service  → /api/identity/audit    returns a flat List
 *   every other svc   → /api/audit/{name}      returns Spring Page<>
 *                                              (we read .content[])
 *
 * The header X-Eg-Silent-403 tells the global error interceptor to
 * stay quiet for these calls — when an auditor lacks access to a
 * specific service we don't want six toasts firing at once.
 */
@Injectable({ providedIn: 'root' })
export class AuditService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;
  private readonly silent = new HttpHeaders({ 'X-Eg-Silent-403': '1' });

  private readonly sources: { url: string; service: string }[] = [
    { url: `${this.base}/api/identity/audit`,         service: 'identity' },
    { url: `${this.base}/api/audit/asset?size=500`,   service: 'asset' },
    { url: `${this.base}/api/audit/billing?size=500`, service: 'billing' },
    { url: `${this.base}/api/audit/notification?size=500`, service: 'notification' },
    { url: `${this.base}/api/audit/outage?size=500`,  service: 'outage' },
    { url: `${this.base}/api/audit/scheduling?size=500`, service: 'scheduling' },
    { url: `${this.base}/api/audit/dr?size=500`,         service: 'demand-response' },
  ];

  listAll(): Observable<AuditLogEntry[]> {
    const calls = this.sources.map((s) =>
      this.http.get<unknown>(s.url, { headers: this.silent }).pipe(
        map((raw) => this.normalize(raw, s.service)),
        catchError(() => of([] as AuditLogEntry[])),
      ),
    );
    return forkJoin(calls).pipe(
      map((arrs) => {
        const flat = ([] as AuditLogEntry[]).concat(...arrs);
        // Sort newest first using whichever timestamp field the row exposes.
        flat.sort((a, b) => {
          const at = AuditService.tsMs(a);
          const bt = AuditService.tsMs(b);
          return bt - at;
        });
        return flat;
      }),
    );
  }

  private normalize(raw: unknown, service: string): AuditLogEntry[] {
    // Pull rows out of either a flat array or a Spring Page object.
    let arr: unknown[] = [];
    if (Array.isArray(raw)) {
      arr = raw;
    } else if (raw && typeof raw === 'object') {
      const obj = raw as Record<string, unknown>;
      if (Array.isArray(obj['content'])) arr = obj['content'] as unknown[];
      else if (Array.isArray(obj['data'])) arr = obj['data'] as unknown[];
      else if (Array.isArray(obj['items'])) arr = obj['items'] as unknown[];
    }
    return arr.map((r) => {
      const o = r as Record<string, unknown>;
      return {
        auditId: Number(o['auditId'] ?? o['audit_id'] ?? o['id'] ?? 0),
        userId: Number(o['userId'] ?? o['user_id'] ?? o['performedBy'] ?? o['performed_by'] ?? 0),
        name: String(o['name'] ?? o['userName'] ?? o['user_name'] ?? o['actor'] ?? '') || '',
        action: String(o['action'] ?? ''),
        resourceType: String(o['resourceType'] ?? o['resource_type'] ?? o['entityType'] ?? o['entity_type'] ?? ''),
        resourceId: Number(o['resourceId'] ?? o['resource_id'] ?? o['entityId'] ?? o['entity_id'] ?? 0),
        details: String(o['details'] ?? o['description'] ?? o['message'] ?? o['changes'] ?? ''),
        timestamp: String(
          o['timestamp']
          ?? o['createdAt']
          ?? o['created_at']
          ?? o['performedAt']
          ?? o['performed_at']
          ?? '',
        ),
        serviceName: (o['serviceName'] as string | undefined) ?? service,
      } as AuditLogEntry;
    });
  }

  private static tsMs(e: AuditLogEntry): number {
    if (!e.timestamp) return 0;
    const t = Date.parse(e.timestamp);
    return Number.isFinite(t) ? t : 0;
  }
}
