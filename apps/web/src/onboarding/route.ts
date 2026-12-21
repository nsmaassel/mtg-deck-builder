/** The three screens, addressed by the URL hash so links and the back button work. */
export type View = 'start' | 'advisor' | 'commander';

export interface Route {
  view: View;
  /** Options after the path, such as `#/commander?commander=Krenko%2C%20Mob%20Boss`. */
  params: URLSearchParams;
}

const VIEWS: readonly View[] = ['start', 'advisor', 'commander'];

/**
 * Which screen a hash names. With no screen named, a first visit opens the start
 * page and a returning visitor goes straight to the deck advisor.
 */
export function parseRoute(hash: string, { firstVisit }: { firstVisit: boolean }): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?', 2);
  const named = VIEWS.find(view => view === path.split('/')[0]);
  return {
    view: named ?? (firstVisit ? 'start' : 'advisor'),
    params: new URLSearchParams(query),
  };
}

const VISITED_KEY = 'mtg:visited:v1';

/** Whether this browser has opened one of the tools before. */
export function hasVisited(): boolean {
  try {
    return localStorage.getItem(VISITED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markVisited(): void {
  try {
    localStorage.setItem(VISITED_KEY, '1');
  } catch {
    // Storage disabled: the start page shows again next time, which is harmless.
  }
}
