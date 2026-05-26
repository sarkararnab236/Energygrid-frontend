import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastsContainerComponent } from './shared/toasts-container.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastsContainerComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly title = signal('energygrid-frontend');
}
