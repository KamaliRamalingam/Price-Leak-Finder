/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import { Route, Routes } from 'react-router-dom';
import PriceLeaksPage from './pages/PriceLeaks/PriceLeaksPage';
import UploadPage from './pages/Upload/UploadPage';
import AppHeader from './components/AppHeader/AppHeader';
import SyntheticDataBanner from './components/SyntheticDataBanner/SyntheticDataBanner';
import ErrorReporterProvider from './components/ErrorBoundary/ErrorBoundary';
import { TopBarProvider } from './contexts/TopBarContext';

/**
 * Application shell.
 *
 * The synthetic-data banner stays pinned at the very top. Below it, one scroll area holds the
 * {@link AppHeader} (large "B2B Price-Leak Finder" title + page tabs) and the routed page, so the
 * header and tabs are on every page and the page's own sticky filter bar sticks to the top of the
 * scroll area once the header has scrolled away.
 */
export default function App() {
  return (
    <ErrorReporterProvider>
      <TopBarProvider>
        <div className="flex h-screen max-w-full flex-col overflow-hidden">
          <SyntheticDataBanner />
          <main className="flex-1 overflow-auto bg-[var(--plf-bg)]">
            <AppHeader />
            <Routes>
              <Route path="/" element={<PriceLeaksPage />} />
              <Route path="/upload" element={<UploadPage />} />
              <Route
                path="*"
                element={
                  <div className="flex h-full items-center justify-center p-8 text-center text-[var(--c3-style-basic-fg-neutral)]">
                    <p>Page not found.</p>
                  </div>
                }
              />
            </Routes>
          </main>
        </div>
      </TopBarProvider>
    </ErrorReporterProvider>
  );
}
