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

          <div className="ml-auto flex items-center gap-3">
            <GitHubStar />
            <div className="flex items-center gap-2 text-[11px] text-faint">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-good shadow-[0_0_8px] shadow-good/70" />
              reading <span className="font-mono text-mut">~/.claude/projects</span>
            </div>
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

// Star button — a plain link, no network call, to keep the app fully local.
function GitHubStar() {
  return (
    <a
      href="https://github.com/last-brain-cell/ContextViz"
      target="_blank"
      rel="noreferrer noopener"
      title="Star ContextViz on GitHub"
      className="group flex items-center gap-1.5 rounded-lg border border-line/70 bg-ink/40 px-2.5 py-1.5 text-[12px] font-medium text-mut transition-colors hover:border-accent/50 hover:text-txt"
    >
      <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z" />
      </svg>
      <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" className="text-faint transition-colors group-hover:text-accent" aria-hidden>
        <path d="M8 .25l2.06 4.18 4.61.67-3.34 3.25.79 4.6L8 10.98 3.88 12.95l.79-4.6L1.33 5.1l4.61-.67L8 .25z" />
      </svg>
      <span>Star</span>
    </a>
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
