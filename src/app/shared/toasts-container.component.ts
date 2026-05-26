import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToastService } from '../core/services/toast.service';

@Component({
  selector: 'app-toasts-container',
  imports: [CommonModule],
  template: `
    <div class="eg-toasts" aria-live="polite" aria-atomic="true">
      @for (t of svc.toasts(); track t.id) {
        <div class="eg-toast" [class.error]="t.tone === 'error'" [class.success]="t.tone === 'success'" role="status">
          <span class="eg-toast-msg">{{ t.message }}</span>
          <button class="eg-toast-close" type="button" aria-label="Dismiss" (click)="svc.remove(t.id)">×</button>
        </div>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastsContainerComponent {
  protected readonly svc = inject(ToastService);
}
