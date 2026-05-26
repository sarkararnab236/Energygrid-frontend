import { Injectable, signal } from '@angular/core';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  duration: number;
}

/** Signal-driven toast store. Auto-removes each toast after its duration. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  readonly toasts = signal<ToastItem[]>([]);

  success(message: string, duration = 3500): void { this.push(message, 'success', duration); }
  error(message: string, duration = 5000):   void { this.push(message, 'error',   duration); }
  info(message: string, duration = 3500):    void { this.push(message, 'info',    duration); }

  remove(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  private push(message: string, tone: ToastTone, duration: number): void {
    const id = this.nextId++;
    this.toasts.update((list) => [...list, { id, message, tone, duration }]);
    if (duration > 0) {
      setTimeout(() => this.remove(id), duration);
    }
  }
}
