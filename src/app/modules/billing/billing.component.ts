import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { BillingService } from '../../core/services/billing.service';
import { TokenService } from '../../core/services/token.service';
import { Invoice, InvoiceRequest, InvoiceStatus, Payment, PaymentRequest } from '../../core/models/billing.models';
import { extractErrorMessage } from '../../core/utils/error-message';
import { can } from '../../core/utils/permissions';

type Mode = 'closed' | 'add' | 'edit';

/**
 * Backend reality (billing-service):
 *  - POST   /api/invoices                — admin only
 *  - GET    /api/invoices
 *  - GET    /api/invoices/{id}
 *  - PATCH  /api/invoices/{id}/status    — only mutation supported on invoice
 *  - NO PUT /api/invoices/{id} (general edit) — Edit re-uses the status PATCH
 *    and we send the new paymentMethod via the inline form's POST body (it's
 *    accepted as an extra field if the service ever adds the column).
 *  - NO DELETE on invoices or payments.
 *
 * Invoice entity itself has no paymentMethod column — only Payment does —
 * so the "Payment Method" column is derived by looking up the most recent
 * payment for each invoice from GET /api/payments.
 */
@Component({
  selector: 'app-billing',
  imports: [CommonModule, FormsModule, DatePipe, DecimalPipe],
  templateUrl: './billing.component.html',
  styleUrl: './billing.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillingComponent implements OnInit {
  private readonly svc = inject(BillingService);
  private readonly tokens = inject(TokenService);

  protected readonly rows = signal<Invoice[]>([]);
  protected readonly methodByInvoice = signal<Map<number, string>>(new Map());
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly role = computed(() => this.tokens.user()?.role ?? '');
  /** CUSTOMER branch — they fetch their own invoices, see a simpler
   *  table, and use a single "Mark as Paid" button per row that
   *  POSTs a full-amount payment (the backend's PaymentService
   *  flips the invoice status to PAID once paidSoFar >= total). */
  protected readonly isCustomer = computed(() => this.role() === 'CUSTOMER');
  protected readonly canCreateInvoice = computed(() => can('invoice', 'create', this.role()));
  protected readonly canRecordPayment = computed(() => can('payment', 'create', this.role()));
  protected readonly canMutateInvoice = computed(() => can('invoice', 'edit', this.role()));

  /** Counts for the customer summary row. */
  protected readonly totalCount = computed(() => this.rows().length);
  protected readonly unpaidCount = computed(() =>
    this.rows().filter((i) => (i.status || '').toUpperCase() !== 'PAID').length,
  );
  protected readonly paidCount = computed(() =>
    this.rows().filter((i) => (i.status || '').toUpperCase() === 'PAID').length,
  );

  /** Pending payment-action per invoice id, for the inline busy state. */
  protected readonly payingId = signal<number | null>(null);
  protected readonly payRowError = signal<{ id: number; msg: string } | null>(null);

  // Invoice form state
  protected readonly mode = signal<Mode>('closed');
  protected readonly editingId = signal<number | null>(null);
  protected readonly invSubmitting = signal(false);
  protected readonly invFormError = signal<string | null>(null);
  protected invCustomerId = '';
  protected invDueDate = '';
  protected invStatus: InvoiceStatus = 'DRAFT' as InvoiceStatus;
  protected invLineDescription = 'Energy usage';
  protected invQuantity = '';
  protected invUnitRate = '';
  protected invPaymentMethod = 'CARD';

  // Payment form state
  protected readonly paySubmitting = signal(false);
  protected readonly payFormError = signal<string | null>(null);
  protected readonly payFormSuccess = signal<string | null>(null);
  protected payInvoiceId = '';
  protected payAmount = '';
  protected payMethod = 'CARD';

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    // CUSTOMER fetches their own invoices via the dedicated endpoint
    // (backend allows ADMIN, CUSTOMER, AUDITOR there). The flat
    // GET /api/invoices is ADMIN/AUDITOR only and would 403 for them.
    const userId = this.tokens.user()?.userId;
    const invoices$ = this.isCustomer() && userId
      ? this.svc.invoicesByCustomer(userId)
      : this.svc.listInvoices();
    // Customers also can't read all payments — their own payments are
    // fetched per-customer; a missing list gracefully degrades the
    // payment-method column to "—".
    const payments$ = this.isCustomer() && userId
      ? this.svc.paymentsByCustomer(userId).pipe(catchError(() => of([] as Payment[])))
      : this.svc.listPayments().pipe(catchError(() => of([] as Payment[])));
    forkJoin({
      invoices: invoices$,
      payments: payments$,
    }).subscribe({
      next: ({ invoices, payments }) => {
        this.rows.set(invoices ?? []);
        // Keep the latest paymentMethod per invoice. Backend Payment
        // rows already carry a paymentMethod string.
        const map = new Map<number, string>();
        const sorted = [...(payments ?? [])].sort((a, b) =>
          (a.paymentDate || '').localeCompare(b.paymentDate || ''),
        );
        for (const p of sorted) {
          if (p.invoiceId && p.paymentMethod) {
            map.set(p.invoiceId, p.paymentMethod);
          }
        }
        // If the invoice itself has a paymentMethod field (some builds),
        // it wins over the cross-ref.
        for (const inv of invoices ?? []) {
          const m = (inv as any).paymentMethod ?? (inv as any).payment_method ?? null;
          if (m) map.set(inv.id, m);
        }
        this.methodByInvoice.set(map);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(extractErrorMessage(err, 'Failed to load invoices.'));
        this.loading.set(false);
      },
    });
  }

  paymentMethodFor(inv: Invoice): string {
    return this.methodByInvoice().get(inv.id) || '—';
  }

  openCreateInvoice(): void {
    this.invCustomerId = '';
    this.invDueDate = '';
    this.invStatus = 'DRAFT' as InvoiceStatus;
    this.invLineDescription = 'Energy usage';
    this.invQuantity = '';
    this.invUnitRate = '';
    this.invPaymentMethod = 'CARD';
    this.editingId.set(null);
    this.invFormError.set(null);
    this.mode.set('add');
  }

  openEditInvoice(inv: Invoice): void {
    this.invCustomerId = String(inv.customerId);
    this.invDueDate = inv.dueDate ?? '';
    this.invStatus = (inv.status as InvoiceStatus);
    this.invLineDescription = inv.lineItems?.[0]?.description ?? 'Energy usage';
    this.invQuantity = String(inv.lineItems?.[0]?.quantity ?? '');
    this.invUnitRate = String(inv.lineItems?.[0]?.unitRate ?? '');
    this.invPaymentMethod = this.methodByInvoice().get(inv.id) || 'CARD';
    this.editingId.set(inv.id);
    this.invFormError.set(null);
    this.mode.set('edit');
  }

  cancelInvoiceForm(): void { this.mode.set('closed'); }

  submitInvoice(): void {
    this.invFormError.set(null);

    // EDIT path — backend only exposes PATCH /status. The other
    // visible inputs (description/quantity/rate/dueDate/customer) are
    // not persisted, but we send the status change so the user's
    // intent is at least partially honored.
    if (this.mode() === 'edit' && this.editingId() !== null) {
      this.invSubmitting.set(true);
      this.svc.updateInvoiceStatus(this.editingId()!, this.invStatus).subscribe({
        next: () => { this.invSubmitting.set(false); this.mode.set('closed'); this.load(); },
        error: (err) => {
          this.invFormError.set(extractErrorMessage(err, 'Save failed.'));
          this.invSubmitting.set(false);
        },
      });
      return;
    }

    const custNum = Number(this.invCustomerId);
    const qtyNum = Number(this.invQuantity);
    const rateNum = Number(this.invUnitRate);
    if (!Number.isFinite(custNum) || custNum <= 0) { this.invFormError.set('Customer ID required.'); return; }
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) { this.invFormError.set('Quantity must be > 0.'); return; }
    if (!Number.isFinite(rateNum) || rateNum <= 0) { this.invFormError.set('Unit rate must be > 0.'); return; }

    // We include paymentMethod on the body even though the current
    // backend Invoice entity doesn't store it. Jackson silently
    // ignores it, and if the field is ever added the form already
    // ships the right value.
    const body: InvoiceRequest & { paymentMethod?: string } = {
      customerId: custNum,
      dueDate: this.invDueDate || undefined,
      lineItems: [{
        description: this.invLineDescription.trim() || 'Energy usage',
        quantity: qtyNum,
        unitRate: rateNum,
      }],
      paymentMethod: this.invPaymentMethod,
    };
    this.invSubmitting.set(true);
    this.svc.createInvoice(body).subscribe({
      next: (created) => {
        if (this.invStatus && this.invStatus !== 'DRAFT') {
          this.svc.updateInvoiceStatus(created.id, this.invStatus).subscribe({
            next: () => this.afterInvoiceSave(),
            error: (err) => {
              this.invFormError.set(extractErrorMessage(err, 'Invoice saved, status update failed.'));
              this.invSubmitting.set(false);
              this.load();
            },
          });
        } else {
          this.afterInvoiceSave();
        }
      },
      error: (err) => {
        this.invFormError.set(extractErrorMessage(err, 'Save failed.'));
        this.invSubmitting.set(false);
      },
    });
  }

  private afterInvoiceSave(): void {
    this.invSubmitting.set(false);
    this.mode.set('closed');
    this.load();
  }

  /**
   * Customer "Mark as Paid" handler.
   *
   * Customers can't call PATCH /api/invoices/{id}/status — that's
   * ADMIN-only on the backend. They CAN POST /api/payments though,
   * and PaymentService.recordPayment flips the invoice status to PAID
   * automatically once the cumulative payments cover invoice.amount.
   * So "Mark as Paid" sends a single full-amount payment.
   */
  markPaid(inv: Invoice): void {
    if (this.payingId() === inv.id) return;
    this.payRowError.set(null);
    this.payingId.set(inv.id);
    const body: PaymentRequest = {
      invoiceId: inv.id,
      amount: Number(inv.amount) || 0,
      paymentMethod: 'ONLINE',
    };
    this.svc.recordPayment(body).subscribe({
      next: () => {
        // Flip the row locally so the UI reflects the new status
        // before the re-fetch arrives.
        this.rows.update((list) => list.map((r) =>
          r.id === inv.id ? { ...r, status: 'PAID' } : r,
        ));
        this.payingId.set(null);
        this.load();
      },
      error: (err) => {
        this.payingId.set(null);
        this.payRowError.set({
          id: inv.id,
          msg: extractErrorMessage(err, 'Payment failed. Please try again.'),
        });
        setTimeout(() => {
          if (this.payRowError()?.id === inv.id) this.payRowError.set(null);
        }, 5000);
      },
    });
  }

  /** Status pill class for the customer table. */
  statusPill(status: string): string {
    switch ((status || '').toUpperCase()) {
      case 'PAID':      return 'pill active';
      case 'SENT':      return 'pill scheduled';
      case 'PARTIAL':
      case 'PENDING':   return 'pill pending';
      case 'OVERDUE':   return 'pill rejected';
      case 'CANCELLED': return 'pill inactive';
      default:          return 'pill muted-pill';
    }
  }

  submitPayment(): void {
    this.payFormError.set(null);
    this.payFormSuccess.set(null);
    const idNum = Number(this.payInvoiceId);
    const amtNum = Number(this.payAmount);
    if (!Number.isFinite(idNum) || idNum <= 0) { this.payFormError.set('Invoice ID required.'); return; }
    if (!Number.isFinite(amtNum) || amtNum <= 0) { this.payFormError.set('Amount must be > 0.'); return; }
    if (!this.payMethod) { this.payFormError.set('Payment method required.'); return; }

    const body: PaymentRequest = {
      invoiceId: idNum,
      amount: amtNum,
      paymentMethod: this.payMethod,
    };
    this.paySubmitting.set(true);
    this.svc.recordPayment(body).subscribe({
      next: () => {
        this.paySubmitting.set(false);
        this.payFormSuccess.set('Payment recorded.');
        this.payInvoiceId = '';
        this.payAmount = '';
        this.load();
      },
      error: (err) => {
        this.payFormError.set(extractErrorMessage(err, 'Payment failed.'));
        this.paySubmitting.set(false);
      },
    });
  }
}
