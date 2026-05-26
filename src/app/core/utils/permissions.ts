/**
 * Centralized permission policy.
 *
 * Each entry documents BOTH the backend @PreAuthorize annotation
 * verbatim AND the policy the frontend actually enforces. Most of the
 * time these match. When they diverge, the divergence is explicit and
 * commented — usually because the frontend is tighter than the
 * backend for a stated business reason.
 *
 * Components must read from this map rather than hard-coding role
 * checks, so the policy can be audited in one place.
 *
 * Source of backend truth: each module's *Controller.java
 * @PreAuthorize annotations under
 * `energygrid-microservices/<service>/src/main/java/.../controller/`.
 *
 * Pattern:
 *   import { can } from '../../core/utils/permissions';
 *   const canCreate = computed(() => can('dispatch', 'create', this.role()));
 */
import { UserRole } from '../models/auth.models';

type ModuleAction = 'view' | 'create' | 'edit' | 'delete';
type ModuleName =
  | 'asset'
  | 'schedule'
  | 'dispatch'
  | 'outage'
  | 'incidentTask'
  | 'workOrder'
  | 'invoice'
  | 'payment'
  | 'notification'
  | 'report'
  | 'users'
  | 'auditLog'
  | 'demandResponseEvent'
  | 'demandResponseProgram'
  | 'demandResponseParticipation';

interface ModulePolicy {
  /** Roles permitted to perform each action in the FRONTEND. */
  view: UserRole[];
  create: UserRole[];
  edit: UserRole[];
  delete: UserRole[];
  /** Backend annotation source for documentation. */
  backend: {
    view: UserRole[] | 'isAuthenticated';
    create: UserRole[] | 'isAuthenticated' | 'none';
    edit: UserRole[] | 'isAuthenticated' | 'none';
    delete: UserRole[] | 'isAuthenticated' | 'none';
  };
  /** Free-form note when frontend differs from backend. */
  note?: string;
}

const POLICIES: Record<ModuleName, ModulePolicy> = {
  asset: {
    // Aligned to the backend AssetController @PreAuthorize literally.
    // PRODUCER can create + edit (they own the generating asset); only
    // ADMIN/OPERATOR can delete (destructive). All authenticated roles
    // except CUSTOMER can read.
    view:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'PRODUCER', 'AUDITOR'],
    create: ['ADMIN', 'OPERATOR', 'PRODUCER'],
    edit:   ['ADMIN', 'OPERATOR', 'PRODUCER'],
    delete: ['ADMIN', 'OPERATOR'],
    backend: {
      view:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'PRODUCER', 'AUDITOR'],
      create: ['ADMIN', 'OPERATOR', 'PRODUCER'],
      edit:   ['ADMIN', 'OPERATOR', 'PRODUCER'],
      delete: ['ADMIN', 'OPERATOR'],
    },
  },

  schedule: {
    view:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'PRODUCER', 'AUDITOR'],
    create: ['ADMIN'],
    edit:   ['ADMIN'],  // backend exposes only PUT /{id}/cancel
    delete: [],         // backend has no DELETE
    backend: {
      view:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'PRODUCER', 'AUDITOR'],
      create: ['ADMIN', 'OPERATOR'],
      edit:   ['ADMIN', 'OPERATOR'],
      delete: 'none',
    },
    note: 'Frontend tightens schedule writes to ADMIN only.',
  },

  dispatch: {
    view:   ['ADMIN', 'OPERATOR', 'AUDITOR'],
    create: ['ADMIN'],  // ← explicit business directive
    edit:   [],          // backend has no PUT/PATCH
    delete: [],          // backend has no DELETE
    backend: {
      view:   ['ADMIN', 'OPERATOR', 'AUDITOR'],
      create: ['ADMIN', 'OPERATOR'],
      edit:   'none',
      delete: 'none',
    },
    note: 'Backend POST /api/dispatch allows ADMIN + OPERATOR. The '
        + 'frontend deliberately tightens create to ADMIN only per '
        + 'product directive — only ADMIN should be able to record a '
        + 'dispatch action from this UI. OPERATOR retains read access.',
  },

  outage: {
    view:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'AUDITOR'],
    create: ['ADMIN'],
    edit:   ['ADMIN'],
    delete: ['ADMIN'],
    backend: {
      view:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'AUDITOR'],
      create: ['ADMIN', 'OPERATOR'],
      edit:   ['ADMIN', 'OPERATOR', 'TECHNICIAN'],
      delete: ['ADMIN'],
    },
    note: 'Frontend tightens outage writes to ADMIN. TECHNICIAN can '
        + 'still update outage status via the backend directly if '
        + 'integrated elsewhere; the UI does not expose it.',
  },

  incidentTask: {
    view:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'AUDITOR'],
    create: ['ADMIN', 'OPERATOR'],
    edit:   ['ADMIN', 'OPERATOR', 'TECHNICIAN'],
    delete: [],
    backend: {
      view:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'AUDITOR'],
      create: ['ADMIN', 'OPERATOR'],
      edit:   ['ADMIN', 'OPERATOR', 'TECHNICIAN'],
      delete: 'none',
    },
  },

  workOrder: {
    view:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'AUDITOR'],
    create: ['ADMIN'],
    edit:   ['ADMIN'],
    delete: ['ADMIN'],
    backend: {
      view:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'AUDITOR'],
      create: ['ADMIN', 'OPERATOR'],
      edit:   ['ADMIN', 'OPERATOR'],
      delete: ['ADMIN', 'OPERATOR'],
    },
    note: 'Frontend tightens work-order writes to ADMIN only.',
  },

  invoice: {
    // CUSTOMER is in `view` so the Billing nav item / dashboard card
    // / route open for them. The Billing component branches on the
    // role: customers fetch their own invoices via
    // GET /api/invoices/customer/{userId} (CUSTOMER allowed), admins
    // fetch the flat list via GET /api/invoices (ADMIN/AUDITOR only).
    view:   ['ADMIN', 'AUDITOR', 'CUSTOMER'],
    create: ['ADMIN'],
    edit:   ['ADMIN'],  // PATCH /status — customers can't call it; they
                        // create a Payment instead and the backend flips
                        // the invoice status when paidSoFar >= total.
    delete: [],
    backend: {
      view:   ['ADMIN', 'AUDITOR', 'CUSTOMER'],  // /customer/{id} variant
      create: ['ADMIN'],
      edit:   ['ADMIN'],
      delete: 'none',
    },
  },

  payment: {
    view:   ['ADMIN', 'AUDITOR'],
    create: ['ADMIN', 'CUSTOMER'],
    edit:   [],
    delete: [],
    backend: {
      view:   ['ADMIN', 'AUDITOR'],
      create: ['ADMIN', 'CUSTOMER'],
      edit:   'none',
      delete: 'none',
    },
  },

  notification: {
    view:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'PRODUCER', 'CUSTOMER', 'AUDITOR'],
    create: [], // created server-side; frontend never POSTs
    edit:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'PRODUCER', 'CUSTOMER', 'AUDITOR'], // mark-read
    delete: [],
    backend: {
      view:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'PRODUCER', 'CUSTOMER', 'AUDITOR'],
      create: 'isAuthenticated',
      edit:   ['ADMIN', 'OPERATOR', 'TECHNICIAN', 'PRODUCER', 'CUSTOMER', 'AUDITOR'],
      delete: 'none',
    },
  },

  report: {
    // Reports page is a client-side CSV export — no dedicated backend
    // endpoint. View access mirrors who can usefully extract data:
    // ADMIN, OPERATOR, AUDITOR. Producers and customers don't get the
    // report scopes the dropdown offers, so the page itself is hidden.
    view:   ['ADMIN', 'OPERATOR', 'AUDITOR'],
    create: [],
    edit:   [],
    delete: [],
    backend: {
      view:   ['ADMIN', 'OPERATOR', 'AUDITOR'],
      create: 'none',
      edit:   'none',
      delete: 'none',
    },
    note: 'No backend report endpoint exists; CSV is generated '
        + 'client-side from each module\'s list endpoint. Visibility '
        + 'is the union of those modules\' GET allowances.',
  },

  users: {
    // Admin User Management page. Backend GET /api/admin/users is
    // open to any authenticated user (the technician picker etc.
    // depend on it), but the UI for managing accounts is admin-only.
    view:   ['ADMIN'],
    create: [],          // self-registration handles this
    edit:   ['ADMIN'],   // approve / restore
    delete: ['ADMIN'],   // soft-delete
    backend: {
      view:   'isAuthenticated',
      create: 'none',
      edit:   ['ADMIN'],
      delete: ['ADMIN'],
    },
    note: 'Backend list endpoint is open to any authenticated user '
        + 'because the technician picker and the user-card popup need '
        + 'it; the dedicated /app/users page restricts to ADMIN.',
  },

  auditLog: {
    view:   ['ADMIN', 'AUDITOR'],
    create: [],
    edit:   [],
    delete: [],
    backend: {
      view:   'isAuthenticated',
      create: 'none',
      edit:   'none',
      delete: 'none',
    },
    note: 'Backend allows any authenticated read; the page is '
        + 'restricted to ADMIN/AUDITOR for compliance UX.',
  },

  demandResponseEvent: {
    view:   ['ADMIN', 'OPERATOR', 'PRODUCER', 'CUSTOMER', 'AUDITOR'],
    create: ['ADMIN', 'OPERATOR'],
    edit:   ['ADMIN', 'OPERATOR'], // lifecycle PATCH actions
    delete: [],
    backend: {
      view:   'isAuthenticated',
      create: 'isAuthenticated',
      edit:   'isAuthenticated',
      delete: 'none',
    },
    note: 'Frontend tightens DR event writes to ADMIN/OPERATOR for UI '
        + 'clarity — CUSTOMER/PRODUCER still see events but participate '
        + 'via the participation endpoints, not the event lifecycle.',
  },

  demandResponseProgram: {
    view:   ['ADMIN', 'OPERATOR', 'PRODUCER', 'CUSTOMER', 'AUDITOR'],
    create: ['ADMIN', 'OPERATOR'],
    edit:   [],
    delete: [],
    backend: {
      view:   'isAuthenticated',
      create: 'isAuthenticated',
      edit:   'none',
      delete: 'none',
    },
  },

  demandResponseParticipation: {
    view:   ['ADMIN', 'OPERATOR', 'AUDITOR'],
    create: ['ADMIN', 'OPERATOR', 'PRODUCER', 'CUSTOMER'], // join
    edit:   ['ADMIN', 'OPERATOR', 'PRODUCER', 'CUSTOMER'], // report/opt-out (verify is admin/op only — see canVerify in component)
    delete: [],
    backend: {
      view:   ['ADMIN', 'OPERATOR', 'AUDITOR'],
      create: ['ADMIN', 'OPERATOR', 'PRODUCER', 'CUSTOMER'],
      edit:   ['ADMIN', 'OPERATOR', 'PRODUCER', 'CUSTOMER'],
      delete: 'none',
    },
  },
};

/** Centralized permission check. */
export function can(module: ModuleName, action: ModuleAction, role: string | null | undefined): boolean {
  if (!role) return false;
  const policy = POLICIES[module];
  if (!policy) return false;
  return policy[action].includes(role as UserRole);
}
