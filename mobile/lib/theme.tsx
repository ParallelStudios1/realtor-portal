import React, { createContext, useContext, useMemo } from 'react';
import { useAuth } from './auth';
import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import { Firm } from './database.types';

type ThemeContextType = {
  firm: Firm | null;
  isLoading: boolean;
  colors: {
    primary: string;
    secondary: string;
    background: string;
    surface: string;
    text: string;
    textSecondary: string;
    border: string;
    error: string;
    success: string;
    warning: string;
  };
  logoUrl: string | null;
};

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

// Same ink palette as the web app (Tailwind slate): light gray screens,
// white cards with a hairline border, near-black text. The firm's brand
// color replaces `primary` when one is set.
const defaultColors = {
  primary: '#0F172A',
  secondary: '#334155',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  text: '#0F172A',
  textSecondary: '#64748B',
  border: '#E2E8F0',
  error: '#E11D48',
  success: '#059669',
  warning: '#D97706',
};

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { userProfile } = useAuth();

  // Fetch firm when user has a firm_id
  const { data: firm, isLoading } = useQuery({
    queryKey: ['firm', userProfile?.firm_id],
    queryFn: async () => {
      if (!userProfile?.firm_id) return null;
      const { data, error } = await supabase
        .from('firms')
        .select('*')
        .eq('id', userProfile.firm_id)
        .single();
      if (error) throw error;
      return data as Firm;
    },
    enabled: !!userProfile?.firm_id,
  });

  const colors = useMemo(
    () => ({
      ...defaultColors,
      // Prefer new branding columns (brand_color/accent_color), fall back to legacy.
      primary: firm?.brand_color ?? firm?.primary_color ?? defaultColors.primary,
      secondary: firm?.accent_color ?? firm?.secondary_color ?? defaultColors.secondary,
    }),
    [firm]
  );

  const value: ThemeContextType = {
    firm: firm ?? null,
    isLoading,
    colors,
    logoUrl: firm?.logo_url ?? null,
  };

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
