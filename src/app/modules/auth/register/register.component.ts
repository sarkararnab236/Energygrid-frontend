import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../../../core/services/auth.service';
import { UserRole } from '../../../core/models/auth.models';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_PATTERN = /^[A-Za-z][A-Za-z\s'.-]*$/;
const PHONE_PATTERN = /^\d{10,}$/;

type FormField =
  | 'name' | 'username' | 'email' | 'phone'
  | 'password' | 'confirmPassword' | 'role';

@Component({
  selector: 'app-register',
  imports: [CommonModule, RouterLink, ReactiveFormsModule],
  templateUrl: './register.component.html',
  styleUrl: './register.component.css',
})
export class RegisterComponent {
  private formBuilder = inject(FormBuilder);
  private auth = inject(AuthService);

  loading = signal(false);
  successMessage = signal<string | null>(null);
  serverError = signal<string | null>(null);
  fieldErrors = signal<Record<string, string>>({});

  roles = [
    { value: 'OPERATOR', label: 'Operator' },
    { value: 'TECHNICIAN', label: 'Technician' },
    { value: 'PRODUCER', label: 'Producer' },
    { value: 'CUSTOMER', label: 'Customer' },
    { value: 'AUDITOR', label: 'Auditor' },
  ];

  form = this.formBuilder.nonNullable.group({
    name: [''],
    username: [''],
    email: [''],
    phone: [''],
    password: [''],
    confirmPassword: [''],
    role: ['' as UserRole | ''],
  });

  passwordStrength = computed(() => this.scorePassword(this.form.get('password')!.value || ''));

  constructor() {
    this.clearErrorsWhenUserTypes();
  }

  private clearErrorsWhenUserTypes(): void {
    const fields: FormField[] = ['name', 'username', 'email', 'phone', 'password', 'confirmPassword', 'role'];
    for (const field of fields) {
      this.form.get(field)!.valueChanges.subscribe(() => this.clearError(field));
    }
    this.form.get('password')!.valueChanges.subscribe(() => this.clearError('confirmPassword'));
  }

  hasError(field: FormField): boolean {
    return !!this.fieldErrors()[field];
  }

  errorOf(field: FormField): string {
    return this.fieldErrors()[field] || '';
  }

  isNonCustomer(): boolean {
    const role = this.form.get('role')!.value;
    return !!role && role !== 'CUSTOMER';
  }

  private clearError(field: FormField): void {
    if (!this.fieldErrors()[field]) return;
    this.fieldErrors.update((errors) => {
      const next = { ...errors };
      delete next[field];
      return next;
    });
  }

  private scorePassword(password: string) {
    if (!password) return { score: 0, label: '', color: '#e5e7eb' };
    let score = 0;
    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/\d/.test(password)) score++;
    if (score <= 1) return { score: 1, label: 'Weak', color: '#ef4444' };
    if (score === 2) return { score: 2, label: 'Medium', color: '#f59e0b' };
    return { score: 3, label: 'Strong', color: '#10b981' };
  }

  submit(): void {
    this.serverError.set(null);
    this.successMessage.set(null);
    if (!this.validate()) return;

    this.loading.set(true);
    const values = this.form.getRawValue();
    const email = values.email.trim();

    this.auth.register({
      name: values.name.trim(),
      username: values.username.trim(),
      email,
      phone: values.phone.trim(),
      password: values.password,
      role: values.role as UserRole,
    }).subscribe({
      next: () => {
        this.loading.set(false);
        this.successMessage.set(this.buildSuccessMessage(values.role));
      },
      error: (err) => {
        this.loading.set(false);
        this.serverError.set(this.readError(err));
      },
    });
  }

  private buildSuccessMessage(role: string): string {
    if (role === 'CUSTOMER') {
      return 'Account created! You can now log in.';
    }
    return 'Registration submitted. Awaiting admin approval before you can log in.';
  }

  private readError(err: any): string {
    return (err?.error?.message) || (err?.error?.error) || 'Registration failed.';
  }

  private validate(): boolean {
    const values = this.form.getRawValue();
    const errors: Record<string, string> = {};

    this.validateName(values.name, errors);
    this.validateUsername(values.username, errors);
    this.validateEmail(values.email, errors);
    this.validatePhone(values.phone, errors);
    this.validatePassword(values.password, errors);
    this.validateConfirmPassword(values.password, values.confirmPassword, errors);
    if (!values.role) errors['role'] = 'Please select a role';

    this.fieldErrors.set(errors);
    return Object.keys(errors).length === 0;
  }

  private validateName(name: string, errors: Record<string, string>): void {
    const value = (name || '').trim();
    if (!value) errors['name'] = 'Full name is required';
    else if (value.length < 2) errors['name'] = 'Name must be at least 2 characters';
    else if (!NAME_PATTERN.test(value)) errors['name'] = 'Name can only contain letters and spaces';
  }

  private validateUsername(username: string, errors: Record<string, string>): void {
    const value = (username || '').trim();
    if (!value) errors['username'] = 'Username is required';
    else if (value.length < 3) errors['username'] = 'Username must be at least 3 characters';
  }

  private validateEmail(email: string, errors: Record<string, string>): void {
    const value = (email || '').trim();
    if (!value) errors['email'] = 'Email is required';
    else if (!EMAIL_PATTERN.test(value)) errors['email'] = 'Enter a valid email address';
  }

  private validatePhone(phone: string, errors: Record<string, string>): void {
    const value = (phone || '').trim();
    if (!value) errors['phone'] = 'Phone is required';
    else if (!PHONE_PATTERN.test(value)) errors['phone'] = 'Enter a valid phone number';
  }

  private validatePassword(password: string, errors: Record<string, string>): void {
    if (!password) errors['password'] = 'Password is required';
    else if (password.length < 8) errors['password'] = 'Password must be at least 8 characters';
    else if (!/[A-Z]/.test(password)) errors['password'] = 'Password must contain at least one uppercase letter';
    else if (!/\d/.test(password)) errors['password'] = 'Password must contain at least one number';
  }

  private validateConfirmPassword(password: string, confirm: string, errors: Record<string, string>): void {
    if (!confirm) errors['confirmPassword'] = 'Please confirm your password';
    else if (confirm !== password) errors['confirmPassword'] = 'Passwords do not match';
  }
}
