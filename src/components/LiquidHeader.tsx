import { useState } from 'react';
import { Globe, Menu, Moon, ShoppingBag, Sun, X } from 'lucide-react';
import type { Banner, Lang } from '../types/store';
import { T } from '../lib/i18n';

export type ActiveRoute =
  | { view: 'home' }
  | { view: 'product'; slug: string }
  | { view: 'checkout' }
  | { view: 'account' }
  | { view: 'admin' };

interface LiquidHeaderProps {
  lang: Lang;
  darkMode: boolean;
  route: ActiveRoute;
  bagCount: number;
  promoStrip?: Banner;
  onNavigate: (route: ActiveRoute) => void;
  onJumpToSection: (sectionId: string, filterMode?: 'all' | 'offers') => void;
  onOpenCart: () => void;
  onToggleTheme: () => void;
  onToggleLang?: () => void;
}

export function LiquidHeader({
  lang,
  darkMode,
  route,
  bagCount,
  promoStrip,
  onNavigate,
  onJumpToSection,
  onOpenCart,
  onToggleTheme,
  onToggleLang,
}: LiquidHeaderProps) {
  const [stripDismissed, setStripDismissed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const t = T[lang];

  return (
    <>
      {promoStrip && !stripDismissed && (
        <div className="bg-zinc-950 text-zinc-100 dark:bg-zinc-900 border-b border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-9 flex items-center justify-between gap-4 text-xs">
            <button
              type="button"
              onClick={() => onJumpToSection('catalog-section', 'offers')}
              className="truncate text-left hover:text-sky-300 transition-colors cursor-pointer"
            >
              {lang === 'es' ? promoStrip.titleEs : promoStrip.titleEn}
              <span className="hidden sm:inline text-zinc-400">
                {' '}
                · {lang === 'es' ? promoStrip.subtitleEs : promoStrip.subtitleEn}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setStripDismissed(true)}
              aria-label="Dismiss banner"
              className="p-1 text-zinc-400 hover:text-white transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-40 liquid-glass border-b border-black/5 dark:border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => onNavigate({ view: 'home' })}
            className="font-display text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-500 rounded"
          >
            Apple - Tampa
          </button>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600 dark:text-zinc-300">
            <button
              type="button"
              onClick={() => {
                onNavigate({ view: 'home' });
                setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 30);
              }}
              className={`whitespace-nowrap shrink-0 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer ${
                route.view === 'home' ? 'text-zinc-950 dark:text-white underline underline-offset-4' : ''
              }`}
            >
              {t.navStore}
            </button>
            <button
              type="button"
              onClick={() => onJumpToSection('catalog-section', 'all')}
              className="whitespace-nowrap shrink-0 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
            >
              {t.navCategories}
            </button>
            <button
              type="button"
              onClick={() => onJumpToSection('catalog-section', 'offers')}
              className="whitespace-nowrap shrink-0 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
            >
              {t.navOffers}
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'account' })}
              className={`whitespace-nowrap shrink-0 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer ${
                route.view === 'account' ? 'text-zinc-950 dark:text-white underline underline-offset-4' : ''
              }`}
            >
              {t.navAccount}
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'admin' })}
              className={`whitespace-nowrap shrink-0 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer ${
                route.view === 'admin' ? 'text-zinc-950 dark:text-white underline underline-offset-4' : ''
              }`}
            >
              {t.navAdmin}
            </button>
          </nav>

          {/* Zone 3: Language, Theme Toggle + Bag Action */}
          <div className="flex items-center gap-2 shrink-0">
            {onToggleLang && (
              <button
                type="button"
                onClick={onToggleLang}
                title={lang === 'es' ? 'Switch to English' : 'Cambiar a Español'}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 h-9 rounded-full liquid-glass-subtle text-xs font-semibold text-zinc-800 dark:text-zinc-100 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{lang.toUpperCase()}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              title={
                darkMode
                  ? lang === 'es'
                    ? 'Cambiar a Modo Claro'
                    : 'Switch to Light Mode'
                  : lang === 'es'
                    ? 'Cambiar a Modo Oscuro'
                    : 'Switch to Dark Mode'
              }
              aria-label={
                darkMode
                  ? lang === 'es'
                    ? 'Cambiar a Modo Claro'
                    : 'Switch to Light Mode'
                  : lang === 'es'
                    ? 'Cambiar a Modo Oscuro'
                    : 'Switch to Dark Mode'
              }
              className="liquid-pill-btn w-9 h-9 rounded-full liquid-glass-subtle flex items-center justify-center text-zinc-800 dark:text-zinc-100 cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenCart}
              className="liquid-pill-btn inline-flex items-center gap-2 px-4 py-2 rounded-full bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>
                {t.bag} ({bagCount})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation"
              className="md:hidden p-2 rounded-lg text-zinc-700 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-black/5 dark:border-white/10 px-4 py-3 flex flex-wrap gap-3 text-sm font-medium bg-white/90 dark:bg-zinc-950/90 backdrop-blur-xl">
            <button
              type="button"
              onClick={() => {
                onNavigate({ view: 'home' });
                setMobileMenuOpen(false);
              }}
              className="px-3 py-2 rounded-lg text-zinc-800 dark:text-zinc-100"
            >
              {t.navStore}
            </button>
            <button
              type="button"
              onClick={() => {
                onJumpToSection('catalog-section', 'all');
                setMobileMenuOpen(false);
              }}
              className="px-3 py-2 rounded-lg text-zinc-800 dark:text-zinc-100"
            >
              {t.navCategories}
            </button>
            <button
              type="button"
              onClick={() => {
                onJumpToSection('catalog-section', 'offers');
                setMobileMenuOpen(false);
              }}
              className="px-3 py-2 rounded-lg text-zinc-800 dark:text-zinc-100"
            >
              {t.navOffers}
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate({ view: 'account' });
                setMobileMenuOpen(false);
              }}
              className="px-3 py-2 rounded-lg text-zinc-800 dark:text-zinc-100"
            >
              {t.navAccount}
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate({ view: 'admin' });
                setMobileMenuOpen(false);
              }}
              className={`px-3 py-2 rounded-lg text-zinc-800 dark:text-zinc-100 ${
                route.view === 'admin' ? 'bg-black/10 dark:bg-white/15 font-bold' : ''
              }`}
            >
              {t.navAdmin}
            </button>
            {onToggleLang && (
              <button
                type="button"
                onClick={() => {
                  onToggleLang();
                  setMobileMenuOpen(false);
                }}
                className="px-3 py-2 rounded-lg text-sky-700 dark:text-sky-400 font-semibold"
              >
                {lang === 'es' ? 'English (EN)' : 'Español (ES)'}
              </button>
            )}
          </div>
        )}
      </header>
    </>
  );
}
