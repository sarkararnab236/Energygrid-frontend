import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'app-login',
  imports: [CommonModule, RouterLink, ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly loading = signal(false);

  // Submit-time errors per field. Cleared as soon as the user types in
  // a field — we don't run validation on every keystroke to avoid the
  // page nagging while someone is mid-thought.
  protected readonly errors = signal<{ email?: string; password?: string }>({});

  protected readonly form = this.fb.nonNullable.group({
    email: [''],
    password: [''],
    remember: [false],
  });

  ngOnInit(): void {
    if (this.auth.isAuthenticated()) {
      this.router.navigate(['/app/dashboard'], { replaceUrl: true });
      return;
    }
    this.form.get('email')!.valueChanges.subscribe(() => this.clearError('email'));
    this.form.get('password')!.valueChanges.subscribe(() => this.clearError('password'));
  }

  private clearError(field: 'email' | 'password'): void {
    if (!this.errors()[field]) return;
    this.errors.update((e) => ({ ...e, [field]: undefined }));
  }

  protected hasError(field: 'email' | 'password'): boolean {
    return !!this.errors()[field];
  }

  protected errorOf(field: 'email' | 'password'): string {
    return this.errors()[field] ?? '';
  }

  private validate(): boolean {
    const v = this.form.getRawValue();
    const email = (v.email || '').trim();
    const password = v.password || '';
    const next: { email?: string; password?: string } = {};
    if (!email) next.email = 'Email is required';
    else if (!EMAIL_RE.test(email)) next.email = 'Enter a valid email address';
    if (!password) next.password = 'Password is required';
    else if (password.length < 6) next.password = 'Password must be at least 6 characters';
    this.errors.set(next);
    return !next.email && !next.password;
  }

  protected submit(): void {
    if (!this.validate()) return;
    this.loading.set(true);
    const v = this.form.getRawValue();
    const credentials = { email: (v.email || '').trim(), password: v.password || '' };
    this.auth.login(credentials, !!v.remember).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.toast.success(`Welcome back, ${res.name}!`);
        this.router.navigate(['/app/dashboard'], { replaceUrl: true });
      },
      error: (err) => {
        this.loading.set(false);
        const msg = err.error?.message
          || err.error?.error
          || (typeof err.error === 'string' ? err.error : null)
          || 'Login failed. Check your credentials.';
        this.toast.error(msg);
      },
    });
  }
}
