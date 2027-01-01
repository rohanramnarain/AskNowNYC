import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { usesBundledSnapshots } from './platform';

if (usesBundledSnapshots()) {
  document.documentElement.classList.add('ios-guest');
  void import('./ios-guest.css');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
