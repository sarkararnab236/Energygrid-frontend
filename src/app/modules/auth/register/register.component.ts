import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../../../core/services/auth.service';
import { UserRole } from '../../../core/models/auth.models';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_RE = /^[A-Za-z][A-Za-z\s'.-]*$/;
const PHONE_RE = /^\d{10,}$/;

type Field = 'name' | 'username' | 'email' | 'phone' | 'password' | 'confirmPassword' | 'role';

@Component({
  selector: 'app-register',
  imports: [CommonModule, RouterLink, ReactiveFormsModule],
  templateUrl: './register.component.html',
  styleUrl: './register.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);

  protected readonly loading = signal(false);
  protected readonly successMsg = signal<string | null>(null);
  protected readonly serverError = signal<string | null>(null);
  protected readonly errors = signal<Partial<Record<Field, string>>>({});

  protected readonly roles: { value: UserRole; label: string }[] = [
    { value: 'OPERATOR',   label: 'Operator' },
    { value: 'TECHNICIAN', label: 'Technician' },
    { value: 'PRODUCER',   label: 'Producer' },
    { value: 'CUSTOMER',   label: 'Customer' },
    { value: 'AUDITOR',    label: 'Auditor' },
  ];

  protected readonly form = this.fb.nonNullable.group({
    name: [''],
    username: [''],
    email: [''],
    phone: [''],
    password: [''],
    confirmPassword: [''],
    role: ['' as UserRole | ''],
  });

  /** Password strength based on the rules required for an "8 chars +
   *  uppercase + number" password. 0–3 conditions met. */
  protected readonly strength = computed<{ score: number; label: string; color: string }>(() => {
    const p = this.form.get('password')!.value || '';
    if (!p) return { score: 0, label: '', color: '#e5e7eb' };
    let score = 0;
    if (p.length >= 8) score++;
    if (/[A-Z]/.test(p)) score++;
    if (/\d/.test(p)) score++;
    if (score <= 1) return { score: 1, label: 'Weak',   color: '#ef4444' };
    if (score === 2) return { score: 2, label: 'Medium', color: '#f59e0b' };
    return { score: 3, label: 'Strong', color: '#10b981' };
  });

  // Re-evaluate confirmPassword when password changes.
  constructor() {
    const fields: Field[] = ['name', 'username', 'email', 'phone', 'password', 'confirmPassword', 'role'];
    for (const f of fields) {
      this.form.get(f)!.valueChanges.subscribe(() => this.clearError(f));
    }
    this.form.get('password')!.valueChanges.subscribe(() => this.clearError('confirmPassword'));
  }

  hasError(f: Field): boolean { return !!this.errors()[f]; }
  errorOf(f: Field): string { return this.errors()[f] ?? ''; }
  isNonCustomer(): boolean {
    const r = this.form.get('role')!.value;
    return !!r && r !== 'CUSTOMER';
  }

  private clearError(f: Field): void {
    if (!this.errors()[f]) return;
    this.errors.update((e) => { const n = { ...e }; delete n[f]; return n; });
  }

  private validate(): boolean {
    const v = this.form.getRawValue();
    const next: Partial<Record<Field, string>> = {};

    const name = (v.name || '').trim();
    if (!name) next.name = 'Full name is required';
    else if (name.length < 2) next.name = 'Name must be at least 2 characters';
    else if (!NAME_RE.test(name)) next.name = 'Name can only contain letters and spaces';

    const username = (v.username || '').trim();
    if (!username) next.username = 'Username is required';
    else if (username.length < 3) next.username = 'Username must be at least 3 characters';

    const email = (v.email || '').trim();
    if (!email) next.email = 'Email is required';
    else if (!EMAIL_RE.test(email)) next.email = 'Enter a valid email address';

    const phone = (v.phone || '').trim();
    if (!phone) next.phone = 'Phone is required';
    else if (!PHONE_RE.test(phone)) next.phone = 'Enter a valid phone number';

    const password = v.password || '';
    if (!password) next.password = 'Password is required';
    else if (password.length < 8) next.password = 'Password must be at least 8 characters';
    else if (!/[A-Z]/.test(password)) next.password = 'Password must contain at least one uppercase letter';
    else if (!/\d/.test(password)) next.password = 'Password must contain at least one number';

    const confirm = v.confirmPassword || '';
    if (!confirm) next.confirmPassword = 'Please confirm your password';
    else if (confirm !== password) next.confirmPassword = 'Passwords do not match';

    if (!v.role) next.role = 'Please select a role';

    this.errors.set(next);
    return Object.keys(next).length === 0;
  }

  private stampRegistration(userId: number | undefined | null, email: string): void {
    try {
      const iso = new Date().toISOString();
      if (email) localStorage.setItem(`user_registered_${email.toLowerCase()}`, iso);
      if (userId) localStorage.setItem(`user_registered_${userId}`, iso);
    } catch { /* quota / private-mode — ignore */ }
  }

  protected submit(): void {
    this.serverError.set(null);
    this.successMsg.set(null);
    if (!this.validate()) return;

    this.loading.set(true);
    const v = this.form.getRawValue();
    const email = v.email.trim();
    this.auth
      .register({
        name: v.name.trim(),
        username: v.username.trim(),
        email,
        phone: v.phone.trim(),
        password: v.password,
        role: v.role as UserRole,
      })
      .subscribe({
        next: (res) => {
          // Mirror the registration moment into localStorage so the
          // admin Users table can show "Registered At" even when the
          // backend's createdAt comes back null (legacy rows, or
          // builds that landed before User.@PrePersist existed).
          // Keyed by both email and the returned userId so the
          // Users page can resolve either way.
          this.stampRegistration(res?.userID, email);
          this.loading.set(false);
          this.successMsg.set(
            (v.role as UserRole) === 'CUSTOMER'
              ? 'Account created! You can now log in.'
              : 'Registration submitted. Awaiting admin approval before you can log in.',
          );
        },
        error: (err) => {
          this.loading.set(false);
          this.serverError.set(
            err.error?.message || err.error?.error || 'Registration failed.',
          );
        },
      });
  }
}
