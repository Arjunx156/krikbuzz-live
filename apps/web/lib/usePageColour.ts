import { useEffect } from 'react';
import { coloursOf } from './teams';

/** The browser's own bars, and whatever shows behind the page, join in with its colours. */
export function usePageColour(team: string): void {
  useEffect(() => {
    const { field } = coloursOf(team);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', field);
    document.documentElement.style.backgroundColor = field;
  }, [team]);
}
