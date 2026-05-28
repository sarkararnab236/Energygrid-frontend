import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function passwordsMustMatch(group: AbstractControl) {
  const newPassword = group.get('newPassword')?.value;
  const confirmPassword = group.get('confirmPassword')?.value;
  if (newPassword && confirmPassword && newPassword !== confirmPassword) {
    return { mismatch: true };
  }
  return null;
}

@Component({
  selector: 'app-login',
  imports: [CommonModule, RouterLink, ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
})
export class LoginComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private toast = inject(ToastService);

  view = signal<'login' | 'forgot' | 'reset'>('login');
  loading = signal(false);
  emailError = signal('');
  passwordError = signal('');

  loginForm = this.formBuilder.nonNullable.group({
    email: [''],
    password: [''],
    remember: [false],
  });

  forgotForm = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });

  resetForm = this.formBuilder.nonNullable.group(
    {
      token: ['', [Validators.required]],
      newPassword: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', [Validators.required, Validators.minLength(8)]],
    },
    { validators: passwordsMustMatch },
  );

  ngOnInit(): void {
    if (this.auth.isAuthenticated()) {
      this.router.navigate(['/app/dashboard'], { replaceUrl: true });
      return;
    }
    this.prefillTokenFromQueryParam();
    this.clearErrorsOnTyping();
  }

  private prefillTokenFromQueryParam(): void {
    const token = this.route.snapshot.queryParamMap.get('token');
    if (token) {
      this.resetForm.patchValue({ token });
      this.view.set('reset');
    }
  }

  private clearErrorsOnTyping(): void {
    this.loginForm.get('email')!.valueChanges.subscribe(() => this.emailError.set(''));
    this.loginForm.get('password')!.valueChanges.subscribe(() => this.passwordError.set(''));
  }

  showLogin(): void {
    this.view.set('login');
    this.clearAllErrors();
  }

  showForgot(): void {
    this.view.set('forgot');
    this.clearAllErrors();
  }

  showReset(): void {
    this.view.set('reset');
    this.clearAllErrors();
  }

  private clearAllErrors(): void {
    this.emailError.set('');
    this.passwordError.set('');
  }

  submitLogin(): void {
    if (!this.isLoginValid()) return;

    this.loading.set(true);
    const { email, password, remember } = this.loginForm.getRawValue();
    const credentials = { email: email.trim(), password };

    this.auth.login(credentials, remember).subscribe({
      next: (response) => {
        this.loading.set(false);
        this.toast.success('Welcome back, ' + response.name + '!');
        this.router.navigate(['/app/dashboard'], { replaceUrl: true });
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.error(this.readError(err, 'Login failed. Check your credentials.'));
      },
    });
  }

  private isLoginValid(): boolean {
    const { email, password } = this.loginForm.getRawValue();
    const cleanEmail = (email || '').trim();

    if (!cleanEmail) {
      this.emailError.set('Email is required');
    } else if (!EMAIL_PATTERN.test(cleanEmail)) {
      this.emailError.set('Enter a valid email address');
    } else {
      this.emailError.set('');
    }

    if (!password) {
      this.passwordError.set('Password is required');
    } else if (password.length < 6) {
      this.passwordError.set('Password must be at least 6 characters');
    } else {
      this.passwordError.set('');
    }

    return !this.emailError() && !this.passwordError();
  }

  submitForgot(): void {
    if (this.forgotForm.invalid) {
      this.forgotForm.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    const email = this.forgotForm.getRawValue().email;

    this.auth.forgetPassword(email).subscribe({
      next: (message) => {
        this.loading.set(false);
        this.toast.success(message || 'A reset token was sent to your email.');
        this.showReset();
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.error(this.readError(err, 'Could not send reset email.'));
      },
    });
  }

  submitReset(): void {
    if (this.resetForm.invalid) {
      this.resetForm.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.auth.resetPassword(this.resetForm.getRawValue()).subscribe({
      next: (message) => {
        this.loading.set(false);
        this.toast.success(message || 'Password reset. You can sign in now.');
        this.resetForm.reset();
        this.showLogin();
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.error(this.readError(err, 'Could not reset password.'));
      },
    });
  }

  private readError(err: any, fallback: string): string {
    if (err?.error?.message) return err.error.message;
    if (err?.error?.error) return err.error.error;
    if (typeof err?.error === 'string') return err.error;
    return fallback;
  }
}
