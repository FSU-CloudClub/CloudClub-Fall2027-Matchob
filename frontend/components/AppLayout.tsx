import type { PropsWithChildren, ReactNode } from 'react';
import { BrandMark } from './BrandMark';
import { StepProgress } from './StepProgress';
import { ThemeToggle } from './ThemeToggle';

type AppLayoutProps = PropsWithChildren<{
  defaultTheme: 'light' | 'dark';
  surface?: 'popup' | 'sidepanel';
  /** Extra header controls, shown before the theme toggle. */
  actions?: ReactNode;
  /** Current step, shown in the header band. Omitted on the privacy notice. */
  progress?: { current: number; total: number; label: string };
}>;

// Popup and side panel frame: a slim garnet header band (mark, name, step progress,
// header controls) above a light content area with rounded cards.
export function AppLayout({ children, defaultTheme, surface = 'popup', actions, progress }: AppLayoutProps) {
  return (
    <main className={surface === 'sidepanel' ? 'popup sidepanel' : 'popup'}>
      <header className="app-band">
        <div className="brand">
          <BrandMark />
          <span className="brand-name">Matchob</span>
          {actions && <span className="header-actions">{actions}</span>}
          <ThemeToggle defaultTheme={defaultTheme} />
        </div>
        {progress && <StepProgress current={progress.current} total={progress.total} label={progress.label} onDark />}
      </header>
      <div className="app-content">{children}</div>
    </main>
  );
}
