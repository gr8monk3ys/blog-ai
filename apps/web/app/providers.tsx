'use client';

import { ReactNode, createContext } from 'react';
import ErrorBoundary from '../components/ErrorBoundary';
import ConnectionStatus from '../components/ConnectionStatus';
import { ThemeProvider } from '../hooks/useTheme';
import { BlogNavProvider } from '../lib/blog-nav';

// Create a context for HeadlessUI
export const HeadlessUIContext = createContext({});

interface ProvidersProps {
  children: ReactNode;
  /** Whether the header and footer link to /blog (see lib/blog-nav). */
  showBlog: boolean;
}

export function Providers({ children, showBlog }: ProvidersProps) {
  return (
    <BlogNavProvider showBlog={showBlog}>
      <ThemeProvider>
        <HeadlessUIContext.Provider value={{}}>
          <ErrorBoundary>
            {children}
            <ConnectionStatus />
          </ErrorBoundary>
        </HeadlessUIContext.Provider>
      </ThemeProvider>
    </BlogNavProvider>
  );
}
