import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { AdminService } from '../../core/services/admin.service';
import { TokenService } from '../../core/services/token.service';
import { AdminUser } from '../../core/models/auth.models';
import { extractErrorMessage } from '../../core/utils/error-message';

@Component({
  selector: 'app-profile',
  imports: [CommonModule, DatePipe],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileComponent implements OnInit {
  private readonly svc = inject(AdminService);
  private readonly tokens = inject(TokenService);

  protected readonly profile = signal<AdminUser | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.svc.me().subscribe({
      next: (u) => {
        this.profile.set(u);
        this.loading.set(false);
      },
      error: (err) => {
        // Fall back to whatever we cached at login so the page is at
        // least populated when the /me call 403s for unusual roles.
        const cached = this.tokens.getUser();
        if (cached) {
          this.profile.set({
            userId: cached.userId,
            name: cached.name,
            username: cached.username,
            email: '',
            role: cached.role,
            status: cached.status,
          });
          this.loading.set(false);
          return;
        }
        this.error.set(extractErrorMessage(err, 'Failed to load profile.'));
        this.loading.set(false);
      },
    });
  }
}
