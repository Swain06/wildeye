import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  PawPrint,
  Map,
  Flame,
  Shield,
  Home,
  Moon,
  Sun,
  Menu,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const navItems = [
  { name: 'Dashboard', path: '/', icon: Home, color: 'text-primary' },
  { name: 'Wildlife', path: '/wildlife', icon: PawPrint, color: 'text-primary' },
  { name: 'Habitat', path: '/habitat', icon: Map, color: 'text-success' },
  { name: 'Fire', path: '/fire', icon: Flame, color: 'text-accent' },
  { name: 'Poaching', path: '/poaching', icon: Shield, color: 'text-destructive' },
];

export function Navbar() {
  const [isDark, setIsDark] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const savedTheme = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const shouldBeDark = savedTheme === 'dark' || (!savedTheme && prefersDark);
    setIsDark(shouldBeDark);
    document.documentElement.classList.toggle('dark', shouldBeDark);
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close mobile menu on route change
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  const toggleTheme = () => {
    setIsDark(!isDark);
    document.documentElement.classList.toggle('dark', !isDark);
    localStorage.setItem('theme', !isDark ? 'dark' : 'light');
  };

  return (
    <nav
      className={cn(
        'sticky top-0 z-50 transition-all duration-300',
        scrolled
          ? 'glass shadow-md shadow-primary/5 border-b border-border/60'
          : 'bg-background/90 backdrop-blur-md border-b border-border/40'
      )}
    >
      <div className="container mx-auto px-4">
        <div className="flex h-16 items-center justify-between">
          {/* Logo */}
          <Link
            to="/"
            className="group flex items-center gap-2.5 transition-opacity hover:opacity-85"
          >
            <div className="relative">
              <div className="absolute inset-0 rounded-full bg-primary/20 blur-md group-hover:bg-primary/35 transition-colors duration-300" />
              <PawPrint className="relative h-8 w-8 text-primary transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6" />
            </div>
            <div className="flex flex-col leading-tight">
              <span className="text-lg font-bold tracking-tight gradient-text">WildEye</span>
              <span className="text-[10px] text-muted-foreground font-medium -mt-0.5 hidden sm:block">
                Conservation Platform
              </span>
            </div>
          </Link>

          {/* Desktop Nav */}
          <div className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <Link key={item.path} to={item.path}>
                  <button
                    className={cn(
                      'relative flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-all duration-200',
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                    )}
                  >
                    <item.icon
                      className={cn(
                        'h-4 w-4 transition-transform duration-200',
                        isActive ? 'scale-110' : 'group-hover:scale-105'
                      )}
                    />
                    {item.name}
                    {isActive && (
                      <span className="absolute inset-0 rounded-lg ring-1 ring-primary/30 animate-scale-in" />
                    )}
                  </button>
                </Link>
              );
            })}
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              className="rounded-full hover:bg-primary/10 hover:text-primary transition-all duration-200"
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              <div className="relative">
                {isDark ? (
                  <Sun className="h-5 w-5 animate-scale-in" />
                ) : (
                  <Moon className="h-5 w-5 animate-scale-in" />
                )}
              </div>
            </Button>

            {/* Mobile Menu Toggle */}
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden rounded-lg hover:bg-primary/10 transition-all duration-200"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              aria-label="Toggle menu"
            >
              {isMobileMenuOpen ? (
                <X className="h-5 w-5 animate-scale-in" />
              ) : (
                <Menu className="h-5 w-5 animate-scale-in" />
              )}
            </Button>
          </div>
        </div>

        {/* Mobile Menu */}
        {isMobileMenuOpen && (
          <div className="md:hidden py-3 border-t border-border/40 animate-fade-in-down">
            <div className="flex flex-col gap-1 stagger-children">
              {navItems.map((item) => {
                const isActive = location.pathname === item.path;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setIsMobileMenuOpen(false)}
                  >
                    <button
                      className={cn(
                        'w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium transition-all duration-200',
                        isActive
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                      )}
                    >
                      <item.icon className="h-4 w-4" />
                      {item.name}
                    </button>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
