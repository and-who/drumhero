import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { ConfirmProvider } from './ui/ConfirmDialog';
import { applyTheme, initialTheme } from './ui/theme';

// Before the first render, so the page never shows the wrong theme.
applyTheme(initialTheme());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfirmProvider>
      <App />
    </ConfirmProvider>
  </StrictMode>,
);
