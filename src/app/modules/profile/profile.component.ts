import { Component, OnInit, inject, signal } from '@angular/core';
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
})
export class ProfileComponent implements OnInit {
  private adminService = inject(AdminService);
  private tokens = inject(TokenService);

  profile = signal<AdminUser | null>(null);
  loading = signal(true);
  errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    this.adminService.me().subscribe({
      next: (user) => {
        this.profile.set(user);
        this.loading.set(false);
      },
      error: (err) => this.fallBackToCachedUser(err),
    });
  }

  private fallBackToCachedUser(err: any): void {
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
    this.errorMessage.set(extractErrorMessage(err, 'Failed to load profile.'));
    this.loading.set(false);
  }
}
