import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  Billing,
  BillingRequest,
  Invoice,
  InvoiceRequest,
  Payment,
  PaymentRequest,
} from '../models/billing.models';

@Injectable({ providedIn: 'root' })
export class BillingService {
  private readonly http = inject(HttpClient);
  private readonly billing = `${environment.apiUrl}/api/billing`;
  private readonly invoices = `${environment.apiUrl}/api/invoices`;
  private readonly payments = `${environment.apiUrl}/api/payments`;

  // ---- Invoices ---------------------------------------------------------
  createInvoice(body: InvoiceRequest): Observable<Invoice> {
    return this.http.post<Invoice>(this.invoices, body);
  }
  listInvoices(): Observable<Invoice[]> {
    return this.http.get<Invoice[]>(this.invoices);
  }
  invoicesByCustomer(customerId: number): Observable<Invoice[]> {
    return this.http.get<Invoice[]>(`${this.invoices}/customer/${customerId}`);
  }
  getInvoice(id: number): Observable<Invoice> {
    return this.http.get<Invoice>(`${this.invoices}/${id}`);
  }
  updateInvoiceStatus(id: number, status: string): Observable<Invoice> {
    return this.http.patch<Invoice>(`${this.invoices}/${id}/status`, { status });
  }

  // ---- Payments ---------------------------------------------------------
  recordPayment(body: PaymentRequest): Observable<Payment> {
    return this.http.post<Payment>(this.payments, body);
  }
  listPayments(): Observable<Payment[]> {
    return this.http.get<Payment[]>(this.payments);
  }
  paymentsByCustomer(customerId: number): Observable<Payment[]> {
    return this.http.get<Payment[]>(`${this.payments}/customer/${customerId}`);
  }
  paymentsByInvoice(invoiceId: number): Observable<Payment[]> {
    return this.http.get<Payment[]>(`${this.payments}/invoice/${invoiceId}`);
  }

  // ---- Legacy Billing (single bill) -------------------------------------
  createBilling(body: BillingRequest): Observable<Billing> {
    return this.http.post<Billing>(this.billing, body);
  }
  byCustomer(customerId: number): Observable<Billing[]> {
    return this.http.get<Billing[]>(`${this.billing}/${customerId}`);
  }
}
