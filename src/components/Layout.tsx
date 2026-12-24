import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useUniverse } from '../context/UniverseContext';
import { ColorfulLogo } from './ColorfulLogo';

interface LayoutProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

const NAV_LINKS = [
  { label: 'Library', path: '/library' },
  { label: 'Characters', path: '/characters' },
  { label: 'Archive', path: '/archive' },
  { label: 'Universe', path: '/universe' },
  { label: 'Newsroom', path: '/newsroom' },
  { label: 'Reader Zone', path: '/reader-zone' },
  { label: 'About', path: '/about' },
];

export const Layout: React.FC<LayoutProps> = ({
  currentPath,
  onNavigate,
  children,
}) => {
  const { isCreator, siteConfig } = useUniverse();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLinkClick = (path: string) => {
    setMobileMenuOpen(false);
    onNavigate(path);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0E0E10] text-[#F4F1EA]">
      {/* Strict 3-zone single-row header */}
      <header className="sticky top-0 z-40 h-16 bg-[#0E0E10]/95 backdrop-blur-md border-b border-[#F4F1EA]/10">
        <div className="max-w-[1320px] mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark with Colorful Logo */}
          <button
            type="button"
            onClick={() => handleLinkClick('/')}
            className="flex items-center gap-2.5 text-left font-editorial text-xl sm:text-2xl font-semibold tracking-wide text-[#F4F1EA] hover:text-[#F4F1EA]/85 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ColorfulLogo size="sm" animated={false} glow={false} />
            <span>THE MEMORY THIEF</span>
          </button>

          {/* Zone 2: Clean single-line text nav links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#A8A29E]"
          >
            {NAV_LINKS.map((link) => {
              const isActive =
                currentPath === link.path ||
                (link.path === '/library' && currentPath.startsWith('/reader'));
              return (
                <button
                  key={link.path}
                  type="button"
                  onClick={() => handleLinkClick(link.path)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-[#F4F1EA]'
                      : 'text-[#A8A29E] hover:text-[#F4F1EA]'
                  }`}
                >
                  {link.label}
                  {isActive && (
                    <span className="absolute left-0 right-0 -bottom-0.5 h-px bg-[#B91C1C]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() =>
                handleLinkClick(isCreator ? '/creator/dashboard' : '/creator')
              }
              className="hidden sm:inline-flex items-center px-4 py-2 text-xs font-medium tracking-wider uppercase bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isCreator ? 'Creator Studio' : 'Creator Login'}
            </button>

            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 border border-[#F4F1EA]/15 text-[#F4F1EA] hover:bg-[#161619] transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile navigation panel */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-x-0 top-16 bottom-0 z-30 bg-[#0E0E10] border-t border-[#F4F1EA]/10 overflow-y-auto px-6 py-8">
          <nav className="flex flex-col space-y-2">
            <button
              type="button"
              onClick={() => handleLinkClick('/')}
              className={`text-left py-3 text-lg font-editorial border-b border-[#F4F1EA]/10 ${
                currentPath === '/' ? 'text-[#B91C1C]' : 'text-[#F4F1EA]'
              }`}
            >
              Home
            </button>
            {NAV_LINKS.map((link) => (
              <button
                key={link.path}
                type="button"
                onClick={() => handleLinkClick(link.path)}
                className={`text-left py-3 text-lg font-editorial border-b border-[#F4F1EA]/10 ${
                  currentPath === link.path ? 'text-[#B91C1C]' : 'text-[#F4F1EA]'
                }`}
              >
                {link.label}
              </button>
            ))}
            <div className="pt-6">
              <button
                type="button"
                onClick={() =>
                  handleLinkClick(isCreator ? '/creator/dashboard' : '/creator')
                }
                className="w-full py-3.5 px-4 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-sm font-medium uppercase tracking-wider"
              >
                {isCreator ? 'Creator Studio' : 'Creator Login'}
              </button>
            </div>
          </nav>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Editorial Footer */}
      <footer className="border-t border-[#F4F1EA]/10 bg-[#0B0B0D]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-[#F4F1EA]/10">
            <div className="md:col-span-5 space-y-3">
              <div className="flex items-center gap-3">
                <ColorfulLogo size="sm" animated={false} glow={false} />
                <p className="font-editorial text-2xl font-semibold text-[#F4F1EA]">
                  THE MEMORY THIEF
                </p>
              </div>
              <p className="text-sm italic font-editorial text-[#A8A29E]">
                Some memories were never yours.
              </p>
              <p className="text-xs text-[#A8A29E]/80 leading-relaxed max-w-sm">
                {siteConfig.publisherImprint} — Official digital publishing portal for the
                38-volume psychological-thriller manga series and Mnemosyne Archive.
              </p>
            </div>

            <div className="md:col-span-4 space-y-2 text-sm">
              <p className="text-xs font-mono tracking-widest uppercase text-[#A8A29E] mb-3">
                Catalogue &amp; Dossiers
              </p>
              <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-[#F4F1EA]/80">
                <button
                  type="button"
                  onClick={() => handleLinkClick('/library')}
                  className="text-left hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  Manga Library
                </button>
                <button
                  type="button"
                  onClick={() => handleLinkClick('/universe')}
                  className="text-left hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  Universe Index
                </button>
                <button
                  type="button"
                  onClick={() => handleLinkClick('/characters')}
                  className="text-left hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  Characters
                </button>
                <button
                  type="button"
                  onClick={() => handleLinkClick('/archive')}
                  className="text-left hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  Mnemosyne Archive
                </button>
                <button
                  type="button"
                  onClick={() => handleLinkClick('/newsroom')}
                  className="text-left hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  Newsroom
                </button>
                <button
                  type="button"
                  onClick={() => handleLinkClick('/reader-zone')}
                  className="text-left hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  Reader Zone
                </button>
              </div>
            </div>

            <div className="md:col-span-3 space-y-3 text-sm">
              <p className="text-xs font-mono tracking-widest uppercase text-[#A8A29E]">
                Editorial &amp; Creator
              </p>
              <div className="flex flex-col space-y-2 text-[#F4F1EA]/80">
                <button
                  type="button"
                  onClick={() => handleLinkClick('/about')}
                  className="text-left hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  About the Creator
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleLinkClick(isCreator ? '/creator/dashboard' : '/creator')
                  }
                  className="text-left hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  {isCreator ? 'Creator Studio' : 'Creator Login'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                    window.dispatchEvent(new CustomEvent('tmt-replay-intro'));
                  }}
                  className="text-left text-[#22D3EE]/90 hover:text-[#22D3EE] transition-colors cursor-pointer"
                >
                  Replay 3D Entrance
                </button>
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#A8A29E]">
            <p>
              © {new Date().getFullYear()} {siteConfig.creatorPenName}. All rights reserved.
            </p>
            <p className="font-mono text-[#A8A29E]/70">
              THE MEMORY THIEF · 38 VOLUMES · FIVE ARCS
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
};
