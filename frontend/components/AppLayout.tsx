import type { PropsWithChildren, ReactNode } from 'react';
import { ThemeToggle } from './ThemeToggle';

type AppLayoutProps = PropsWithChildren<{
  defaultTheme: 'light' | 'dark';
  surface?: 'popup' | 'sidepanel';
  /** Extra header controls, shown before the theme toggle. */
  actions?: ReactNode;
}>;

export function AppLayout({ children, defaultTheme, surface = 'popup', actions }: AppLayoutProps) {
  return (
    <main className={surface === 'sidepanel' ? 'popup sidepanel' : 'popup'}>
      <header className="brand">
        <span className="brand-mark" aria-hidden="true">M</span>
        <span>Matchob</span>
        {actions && <span className="header-actions">{actions}</span>}
        <ThemeToggle defaultTheme={defaultTheme} />
      </header>
      {children}
    </main>
  );
}
