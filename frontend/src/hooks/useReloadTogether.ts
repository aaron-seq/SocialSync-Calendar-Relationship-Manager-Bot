import { useEffect } from 'react';

const lists = new EventTarget();

/**
 * The header and each page load their own copy of a list. When one copy loads,
 * the copies whose last load failed try again, so a page's Retry also clears
 * the header's error.
 */
export function useReloadTogether(list: string, failed: boolean, reload: () => void) {
  useEffect(() => {
    if (!failed) {
      lists.dispatchEvent(new Event(list));
      return;
    }
    lists.addEventListener(list, reload);
    return () => lists.removeEventListener(list, reload);
  }, [list, failed, reload]);
}
