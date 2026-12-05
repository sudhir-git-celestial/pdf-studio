import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchAvailableFonts, getFontFileUrl } from '../api/client';
import type { FontOption } from '../types';

export function useAvailableFonts() {
  const query = useQuery({
    queryKey: ['available-fonts'],
    queryFn: fetchAvailableFonts,
    staleTime: 5 * 60_000,
  });

  const fonts: FontOption[] = query.data?.fonts ?? [];

  useEffect(() => {
    if (fonts.length === 0) return;
    const styleId = 'pdf-studio-noto-faces';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    el.textContent = fonts
      .filter((f) => f.available)
      .map(
        (f) =>
          `@font-face { font-family: '${f.css_family}'; src: url('${getFontFileUrl(f.id)}') format('truetype'); font-display: swap; }`,
      )
      .join('\n');
  }, [fonts]);

  return {
    fonts,
    languages: query.data?.languages ?? [],
    isLoading: query.isLoading,
  };
}

export function resolvePreviewFontFamily(fontId: string, fonts: FontOption[]): string {
  const matched = fonts.find((f) => f.id === fontId);
  if (matched) return `'${matched.css_family}', 'Noto Sans', sans-serif`;
  if (fontId === 'helv' || fontId === 'hebo') return "Helvetica, Arial, sans-serif";
  if (fontId === 'times') return "'Times New Roman', 'Noto Serif', Times, serif";
  if (fontId === 'cour') return "'Courier New', 'Noto Sans Mono', monospace";
  return "'Noto Sans', sans-serif";
}
