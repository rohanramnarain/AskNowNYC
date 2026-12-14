import type { ReactNode } from 'react';

export function SiteHeader({ children, performance = false }: { children?: ReactNode; performance?: boolean }) {
  return (
    <header className="masthead">
      <div className="container masthead-inner">
        <a href="/" className="brand" aria-label="AskNowNYC home"><span className="brand-icon" aria-hidden="true"><i /><i /><i /></span><span>AskNow<span className="brand-city">NYC</span></span></a>
        <nav aria-label="Project navigation">
          {performance && <a className="site-nav-link" href="/">Ask a question</a>}
          <a className="site-nav-link performance-link" href="/search-performance/" aria-label="Search Performance" aria-current={performance ? 'page' : undefined}><span>Search </span>Performance</a>
          <a className="site-nav-link" href="https://github.com/rohanramnarain/AskNowNYC" aria-label="AskNowNYC on GitHub" target="_blank" rel="noreferrer">GitHub</a>
          {children}
        </nav>
      </div>
    </header>
  );
}
