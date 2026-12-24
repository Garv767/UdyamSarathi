import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../lib/api';
import { PhotoLedgerTab } from '../PhotoLedgerTab';

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api')>('../../lib/api');
  return {
    ...actual,
    fetchLedger: vi.fn(),
    seedLedgerDemo: vi.fn(),
    createLedgerEntry: vi.fn(),
  };
});

describe('PhotoLedgerTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('triggers one-time seed when ledger is initially empty and skips on second visit', async () => {
    const seededEntries = [
      {
        id: 1,
        founder_name: 'Meena Devi',
        language_pref: 'hi' as const,
        item_name: 'Handmade Papad Packs',
        entry_type: 'sale' as const,
        quantity: 25,
        unit_price_inr: 120,
        total_inr: 3000,
        raw_ocr_text: 'seed',
        created_at: '2026-12-24T00:00:00Z',
      },
    ];

    vi.mocked(api.fetchLedger).mockResolvedValue({
      entries: [],
      summary: {
        total_sales_inr: 0,
        total_expenses_inr: 0,
        net_profit_inr: 0,
        entry_count: 0,
      },
      db_mode: 'fallback',
    });
    vi.mocked(api.seedLedgerDemo).mockResolvedValue({
      entries: seededEntries,
      summary: {
        total_sales_inr: 3000,
        total_expenses_inr: 0,
        net_profit_inr: 3000,
        entry_count: 1,
      },
      db_mode: 'fallback',
    });

    const { unmount } = render(<PhotoLedgerTab language="en" />);

    await waitFor(() => {
      expect(api.seedLedgerDemo).toHaveBeenCalledTimes(1);
    });
    expect(screen.getAllByText('Handmade Papad Packs').length).toBeGreaterThan(0);

    // Remounting after user deleted everything must NOT re-seed zombie rows
    unmount();
    vi.mocked(api.seedLedgerDemo).mockClear();
    render(<PhotoLedgerTab language="en" />);
    await waitFor(() => expect(api.fetchLedger).toHaveBeenCalledTimes(2));
    expect(api.seedLedgerDemo).not.toHaveBeenCalled();
  });

  it('opens the unified localized manual entry form and saves a new entry', async () => {
    vi.mocked(api.fetchLedger).mockResolvedValue({
      entries: [
        {
          id: 1,
          founder_name: 'Meena Devi',
          language_pref: 'en',
          item_name: 'Existing Sale',
          entry_type: 'sale',
          quantity: 1,
          unit_price_inr: 500,
          total_inr: 500,
          raw_ocr_text: 'seed',
          created_at: '2026-12-24T00:00:00Z',
        },
      ],
      summary: {
        total_sales_inr: 500,
        total_expenses_inr: 0,
        net_profit_inr: 500,
        entry_count: 1,
      },
      db_mode: 'fallback',
    });
    vi.mocked(api.createLedgerEntry).mockResolvedValue({
      entries: [
        {
          id: 2,
          founder_name: 'Meena Devi',
          language_pref: 'en',
          item_name: 'Blouse Stitching',
          entry_type: 'sale',
          quantity: 4,
          unit_price_inr: 250,
          total_inr: 1000,
          raw_ocr_text: 'Manual entry',
          created_at: '2026-12-24T00:01:00Z',
        },
      ],
      summary: {
        total_sales_inr: 1000,
        total_expenses_inr: 0,
        net_profit_inr: 1000,
        entry_count: 1,
      },
      db_mode: 'fallback',
    });

    render(<PhotoLedgerTab language="en" />);
    await waitFor(() => expect(api.fetchLedger).toHaveBeenCalled());
    expect(api.seedLedgerDemo).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /add manual entry/i }));

    fireEvent.change(screen.getByLabelText('Item'), {
      target: { value: 'Blouse Stitching' },
    });
    fireEvent.change(screen.getByLabelText('Type'), {
      target: { value: 'sale' },
    });
    fireEvent.change(screen.getByLabelText('Qty'), {
      target: { value: '4' },
    });
    fireEvent.change(screen.getByLabelText('Unit Price'), {
      target: { value: '250' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save entry/i }));

    await waitFor(() => {
      expect(api.createLedgerEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          item_name: 'Blouse Stitching',
          entry_type: 'sale',
          quantity: 4,
          unit_price_inr: 250,
        })
      );
    });
    expect(screen.getAllByText('Blouse Stitching').length).toBeGreaterThan(0);
  });
});
