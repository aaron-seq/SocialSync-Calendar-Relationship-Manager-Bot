import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useReloadTogether } from './useReloadTogether';

const copy = (list: string, failed: boolean) => {
  const reload = vi.fn();
  const { rerender } = renderHook(({ failed }) => useReloadTogether(list, failed, reload), { initialProps: { failed } });
  return { reload, set: (failed: boolean) => rerender({ failed }) };
};

it('reloads the failed copies of a list, and only those, once another copy loads', () => {
  const header = copy('contacts', true);
  const page = copy('contacts', true);
  const other = copy('drafts', true);
  const fine = copy('contacts', false);
  header.reload.mockClear();
  page.reload.mockClear();

  page.set(false); // the page's Retry worked
  expect(header.reload).toHaveBeenCalledOnce();
  for (const { reload } of [page, other, fine]) expect(reload).not.toHaveBeenCalled();

  header.set(false); // and so did the header's reload: nothing left to do
  expect(page.reload).not.toHaveBeenCalled();
  expect(header.reload).toHaveBeenCalledOnce();
});
