import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-forget-password',
  imports: [CommonModule, RouterLink, ReactiveFormsModule],
  templateUrl: './forget-password.component.html',
  styleUrl: './forget-password.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgetPasswordComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  protected readonly loading = signal(false);
  protected readonly sent = signal(false);

  protected readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.auth.forgetPassword(this.form.getRawValue().email).subscribe({
      next: (msg) => {
        this.loading.set(false);
        this.sent.set(true);
        this.toast.success(msg || 'Reset link sent. Check your email.');
      },
      error: (err) => {
        this.loading.set(false);
        const msg = err.error?.message
          || err.error?.error
          || (typeof err.error === 'string' ? err.error : null)
          || 'Could not send reset email.';
        this.toast.error(msg);
      },
    });
  }
}
