import React, { createContext, useContext, useEffect, useState } from 'react';

export const THEMES = [
  {
    id: 'bistro',
    name: 'Warm Bistro',
    desc: 'Cream linen & terracotta',
    mode: 'light',
    swatches: ['#F7F5F0', '#16161A', '#E85D2A'],
  },
  {
    id: 'olive',
    name: 'Olive & Linen',
    desc: 'Mediterranean farm-to-table',
    mode: 'light',
    swatches: ['#F2F5EE', '#18221A', '#4E7A45'],
  },
  {
    id: 'coastal',
    name: 'Coastal Slate',
    desc: 'Modern waterfront & ocean blue',
    mode: 'light',
    swatches: ['#F1F5F9', '#0F172A', '#0284C7'],
  },
  {
    id: 'midnight',
    name: 'Midnight Gold',
    desc: 'Luxury dark & champagne gold',
    mode: 'dark',
    swatches: ['#0D0F14', '#151922', '#D4A853'],
  },
  {
    id: 'espresso',
    name: 'Velvet Espresso',
    desc: 'Steakhouse & merlot dark',
    mode: 'dark',
    swatches: ['#140F10', '#1F1718', '#C24156'],
  },
  {
    id: 'rugged',
    name: 'Rugged Iron',
    desc: 'Cast-iron smokehouse & copper',
    mode: 'dark',
    swatches: ['#171614', '#403C34', '#D97724'],
  },
];

const STORAGE_KEY = 'tablesync_theme';
const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [themeId, setThemeId] = useState(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    return THEMES.some((t) => t.id === saved) ? saved : 'rugged';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', themeId);
    localStorage.setItem(STORAGE_KEY, themeId);
  }, [themeId]);

  const activeTheme = THEMES.find((t) => t.id === themeId) || THEMES[0];

  return (
    <ThemeContext.Provider value={{ themeId, setThemeId, activeTheme, themes: THEMES }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
