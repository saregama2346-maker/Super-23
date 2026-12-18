import { useCallback, useEffect, useState } from 'react';
import { BrandIntroSplash } from './components/BrandIntroSplash';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { UniverseProvider } from './context/UniverseContext';
import { AboutPage } from './pages/AboutPage';
import { ArchivePage } from './pages/ArchivePage';
import { CharactersPage } from './pages/CharactersPage';
import { CreatorDashboardPage } from './pages/CreatorDashboardPage';
import { CreatorLoginPage } from './pages/CreatorLoginPage';
import { HomePage } from './pages/HomePage';
import { LibraryPage } from './pages/LibraryPage';
import { NewsroomPage } from './pages/NewsroomPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ReaderPage } from './pages/ReaderPage';
import { ReaderZonePage } from './pages/ReaderZonePage';
import { UniversePage } from './pages/UniversePage';

const ROUTE_META: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'THE MEMORY THIEF — Official Manga Universe',
    description:
      'Some memories were never yours. Explore the official manga universe of THE MEMORY THIEF across 38 volumes and five arcs.',
  },
  '/library': {
    title: 'Manga Library (38 Volumes) — THE MEMORY THIEF',
    description:
      'Browse all 38 volumes across 5 arcs, 8 spin-offs, 10 one-shots, 6 OVAs, and Archive Books 001–003.',
  },
  '/reader': {
    title: 'Manga Reader — THE MEMORY THIEF',
    description:
      'Read available editions of THE MEMORY THIEF right-to-left with zoom, fullscreen, and keyboard or swipe controls.',
  },
  '/characters': {
    title: 'Characters — THE MEMORY THIEF',
    description:
      'Character profiles and spoiler-protected dossiers from THE MEMORY THIEF universe.',
  },
  '/archive': {
    title: 'Mnemosyne Classified Archive — THE MEMORY THIEF',
    description:
      'Inspect subject files, evidence exhibits, timelines, locations, and classified documents.',
  },
  '/universe': {
    title: 'Universe Index — THE MEMORY THIEF',
    description:
      'Complete architectural overview of all five narrative arcs and companion editions.',
  },
  '/newsroom': {
    title: 'Newsroom — THE MEMORY THIEF',
    description:
      'Official announcements, release schedules, and publishing updates for THE MEMORY THIEF.',
  },
  '/reader-zone': {
    title: 'Reader Zone — THE MEMORY THIEF',
    description:
      'Submit reader theories, vote in official polls, and solve Mnemosyne mystery challenges.',
  },
  '/about': {
    title: 'About the Creator — THE MEMORY THIEF',
    description:
      'Creator biography, editorial statement, and publishing imprint information.',
  },
  '/creator': {
    title: 'Creator Login — THE MEMORY THIEF',
    description: 'Authorized creator sign-in portal.',
  },
  '/creator/dashboard': {
    title: 'Creator Studio — THE MEMORY THIEF',
    description: 'Manage volumes, upload pages and PDFs, and publish updates.',
  },
};

function AppRouter() {
  const [locationState, setLocationState] = useState(() => ({
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
  }));

  useEffect(() => {
    const onPopState = () => {
      setLocationState({
        pathname: window.location.pathname || '/',
        search: window.location.search || '',
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: string) => {
    const url = new URL(to, window.location.origin);
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
    setLocationState({ pathname: url.pathname, search: url.search });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const { pathname, search } = locationState;
  const params = new URLSearchParams(search);

  useEffect(() => {
    const meta = ROUTE_META[pathname] || {
      title: 'Page Not Found — THE MEMORY THIEF',
      description: 'Requested archive record not found.',
    };
    document.title = meta.title;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) {
      descEl.setAttribute('content', meta.description);
    }
  }, [pathname]);

  const renderPage = () => {
    switch (pathname) {
      case '/':
        return <HomePage onNavigate={navigate} />;
      case '/library': {
        const arcParam = Number(params.get('arc')) || null;
        return <LibraryPage initialArcFilter={arcParam} onNavigate={navigate} />;
      }
      case '/reader': {
        const itemId = params.get('id') || 'vol-01';
        return <ReaderPage itemId={itemId} onNavigate={navigate} />;
      }
      case '/characters':
        return <CharactersPage />;
      case '/archive':
        return <ArchivePage />;
      case '/universe':
        return <UniversePage onNavigate={navigate} />;
      case '/newsroom':
        return <NewsroomPage />;
      case '/reader-zone':
        return <ReaderZonePage />;
      case '/about':
        return <AboutPage onNavigate={navigate} />;
      case '/creator':
        return <CreatorLoginPage onNavigate={navigate} />;
      case '/creator/dashboard': {
        const initialTab = params.get('tab') || 'catalogue';
        return (
          <CreatorDashboardPage initialTab={initialTab} onNavigate={navigate} />
        );
      }
      default:
        return <NotFoundPage onNavigate={navigate} />;
    }
  };

  return (
    <>
      <BrandIntroSplash currentPath={pathname} />
      <Layout currentPath={pathname} onNavigate={navigate}>
        {renderPage()}
      </Layout>
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <UniverseProvider>
        <AppRouter />
      </UniverseProvider>
    </ErrorBoundary>
  );
}
