import type { ReactNode } from 'react';
import { ChartNoAxesCombined, Github } from 'lucide-react';
import { performancePagePath } from './platform';

export function SiteHeader({ children, performance = false }: { children?: ReactNode; performance?: boolean }) {
  return (
    <header className="masthead">
      <div className="container masthead-inner">
        <a href="/" className="brand" aria-label="AskNowNYC home"><span className="brand-icon" aria-hidden="true"><i /><i /><i /></span><span>AskNow<span className="brand-city">NYC</span></span></a>
        <nav aria-label="Project navigation">
          {performance && <a className="site-nav-link" href="/">Ask a question</a>}
          <a className="site-nav-link performance-link" href={performancePagePath()} aria-label="Search Performance" aria-current={performance ? 'page' : undefined}>
            <ChartNoAxesCombined className="compact-nav-icon" size={19} aria-hidden="true" /><span>Search </span><span className="nav-label">Performance</span>
          </a>
          <a className="site-nav-link" href="https://github.com/rohanramnarain/AskNowNYC" aria-label="AskNowNYC on GitHub" target="_blank" rel="noreferrer">
            <Github className="compact-nav-icon" size={18} aria-hidden="true" /><span className="nav-label">GitHub</span>
          </a>
          {children}
        </nav>
      </div>
    </header>
  );
}
