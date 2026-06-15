import { Link, Outlet, useLocation } from "react-router-dom";

export default function App() {
  const { pathname } = useLocation();
  // Anything that isn't the dashboard lives in the projects/sessions area.
  const inProjects = pathname !== "/";

  return (
    <div className="min-h-full">
      <div className="cv-backdrop" />

      <header className="sticky top-0 z-20 border-b border-line/70 bg-ink/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1400px] items-center gap-4 px-6 py-3">
          <Link to="/" className="group flex items-center gap-2.5">
            <Logo />
            <div className="leading-none">
              <div className="font-display text-[15px] font-semibold tracking-tight text-txt">
                Context<span className="text-accent">Viz</span>
              </div>
              <div className="mt-0.5 text-[10px] uppercase tracking-[0.22em] text-faint">
                Claude Code analytics
              </div>
            </div>
          </Link>

          <nav className="ml-3 flex items-center gap-1">
            <Tab to="/" active={!inProjects} label="Dashboard" />
            <Tab to="/projects" active={inProjects} label="Projects" />
          </nav>

          <div className="ml-auto flex items-center gap-2 text-[11px] text-faint">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-good shadow-[0_0_8px] shadow-good/70" />
            reading <span className="font-mono text-mut">~/.claude/projects</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}

function Tab({ to, active, label }: { to: string; active: boolean; label: string }) {
  return (
    <Link
      to={to}
      className={`relative rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
        active ? "text-txt" : "text-mut hover:text-txt"
      }`}
    >
      {label}
      {active && (
        <span className="absolute inset-x-2 -bottom-[13px] h-0.5 rounded-full bg-accent" />
      )}
    </Link>
  );
}

function Logo() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden>
      <rect x="1" y="1" width="24" height="24" rx="7" stroke="var(--color-line-2)" />
      <circle cx="13" cy="13" r="6.5" stroke="var(--color-accent)" strokeWidth="1.5" />
      <path d="M13 4.5v17M4.5 13h17" stroke="var(--color-accent)" strokeWidth="1.1" strokeOpacity="0.45" />
      <circle cx="13" cy="13" r="2" fill="var(--color-accent)" />
    </svg>
  );
}
