import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportFileName, useAccount } from './account.bloc';
import { AccountSDK, type AccountExport } from '@/services/accountSDK';
import { clearLocalAccount, getUserId } from '@/services/supabase.service';
import { isLLMConfigured } from '@/services/llm.service';

vi.mock('@/services/accountSDK', () => ({ AccountSDK: { exportAll: vi.fn(), deleteAll: vi.fn() } }));
vi.mock('@/services/supabase.service', () => ({ getUserId: vi.fn(), clearLocalAccount: vi.fn() }));
vi.mock('@/services/llm.service', () => ({ isLLMConfigured: vi.fn() }));

const payload: AccountExport = {
  format: 'socialsync-export',
  version: 1,
  exportedAt: '2026-12-21T10:00:00.000Z',
  contacts: [{ id: 'c1', full_name: 'Alex' }],
  events: [],
  interactions: [],
  drafts: [],
  assets: [],
  preferences: [],
};

// jsdom's Blob has no text(), so read it the old way.
function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

describe('exportFileName', () => {
  it('names the file with the local calendar date', () => {
    expect(exportFileName(new Date(2026, 0, 5, 23, 59))).toBe('socialsync-export-2026-01-05.json');
  });
});

describe('useAccount', () => {
  let createObjectURL: ReturnType<typeof vi.fn>;
  let revokeObjectURL: ReturnType<typeof vi.fn>;
  let clicked: HTMLAnchorElement[];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getUserId).mockResolvedValue('user-1');
    vi.mocked(isLLMConfigured).mockReturnValue(true);
    createObjectURL = vi.fn(() => 'blob:export-1');
    revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('exposes the user id and whether the LLM is configured', async () => {
    const { result } = renderHook(() => useAccount());
    await waitFor(() => expect(result.current.userId).toBe('user-1'));
    expect(result.current.llmConfigured).toBe(true);
  });

  it('reports no user id when the session lookup fails', async () => {
    vi.mocked(getUserId).mockRejectedValue(new Error('Supabase credentials not configured'));
    const { result } = renderHook(() => useAccount());
    await waitFor(() => expect(result.current.userId).toBeNull());
  });

  it('downloads a pretty-printed JSON file and revokes the object URL', async () => {
    vi.mocked(AccountSDK.exportAll).mockResolvedValue({ success: true, data: payload, error: null });
    const { result } = renderHook(() => useAccount());
    await waitFor(() => expect(result.current.userId).toBe('user-1'));

    vi.useFakeTimers({ now: new Date(2026, 11, 21, 9, 30) });
    await act(async () => { await result.current.exportData(); });

    expect(clicked).toHaveLength(1);
    expect(clicked[0].download).toBe('socialsync-export-2026-12-21.json');
    expect(clicked[0].href).toBe('blob:export-1');
    expect(document.body.contains(clicked[0])).toBe(false);

    // A slow save can still be reading the blob long after the click.
    act(() => { vi.advanceTimersByTime(39_999); });
    expect(revokeObjectURL).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:export-1');
    expect(result.current.isExporting).toBe(false);

    vi.useRealTimers();
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    expect(blob.type).toBe('application/json');
    expect(await readBlob(blob)).toBe(JSON.stringify(payload, null, 2));
  });

  it('rejects with the read error and downloads nothing when the export fails', async () => {
    vi.mocked(AccountSDK.exportAll).mockResolvedValue({
      success: false, data: null, error: new Error('Could not read events'),
    });
    const { result } = renderHook(() => useAccount());
    await waitFor(() => expect(result.current.userId).toBe('user-1'));

    await act(async () => {
      await expect(result.current.exportData()).rejects.toThrow('Could not read events');
    });

    expect(createObjectURL).not.toHaveBeenCalled();
    expect(clicked).toHaveLength(0);
    expect(result.current.isExporting).toBe(false);
  });

  describe('deleteData', () => {
    const replace = vi.fn();

    beforeEach(() => {
      vi.stubGlobal('location', { replace });
      vi.mocked(AccountSDK.deleteAll).mockResolvedValue({ success: true, data: null, error: null });
      vi.mocked(clearLocalAccount).mockResolvedValue(undefined);
    });
    afterEach(() => vi.unstubAllGlobals());

    async function mount() {
      const { result } = renderHook(() => useAccount());
      await waitFor(() => expect(result.current.userId).toBe('user-1'));
      return result;
    }

    it('clears this browser only after the server confirmed, then starts again', async () => {
      let confirm!: () => void;
      vi.mocked(AccountSDK.deleteAll).mockReturnValue(new Promise(resolve => {
        confirm = () => resolve({ success: true, data: null, error: null });
      }));
      const result = await mount();

      let done!: Promise<void>;
      act(() => { done = result.current.deleteData(); });
      expect(result.current.isDeleting).toBe(true);
      expect(clearLocalAccount).not.toHaveBeenCalled();

      await act(async () => { confirm(); await done; });
      expect(clearLocalAccount).toHaveBeenCalledOnce();
      expect(replace).toHaveBeenCalledWith('/');
      // Busy until the new page takes over, so nothing can be clicked meanwhile.
      expect(result.current.isDeleting).toBe(true);
    });

    it('keeps everything in this browser when the server delete fails', async () => {
      vi.mocked(AccountSDK.deleteAll).mockResolvedValue({
        success: false, data: null, error: new Error('Nothing was deleted: timeout'),
      });
      const result = await mount();
      await act(async () => {
        await expect(result.current.deleteData()).rejects.toThrow('Nothing was deleted: timeout');
      });
      expect(clearLocalAccount).not.toHaveBeenCalled();
      expect(replace).not.toHaveBeenCalled();
      expect(result.current.isDeleting).toBe(false);
    });

    it('says the server data is gone when only this browser could not be cleared', async () => {
      vi.mocked(clearLocalAccount).mockRejectedValue(new Error('offline'));
      const result = await mount();
      await act(async () => {
        await expect(result.current.deleteData()).rejects.toThrow(
          /data was deleted from the server, but this browser could not be cleared/i
        );
      });
      expect(replace).not.toHaveBeenCalled();
      expect(result.current.isDeleting).toBe(false);
    });
  });
});
