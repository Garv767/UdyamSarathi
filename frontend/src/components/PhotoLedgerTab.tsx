import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  Pencil,
  Plus,
  ReceiptText,
  Store,
  Trash2,
  TrendingDown,
  TrendingUp,
  Undo2,
  Wallet,
  X,
} from 'lucide-react';
import { useSpeech } from '../hooks/useSpeech';
import {
  createLedgerEntry,
  deleteLedgerEntry,
  fetchLedger,
  formatINR,
  seedLedgerDemo,
  submitVoiceLedger,
  updateLedgerEntry,
  uploadReceiptOCR,
} from '../lib/api';
import { COPY } from '../lib/i18n';
import {
  ImagePreparationError,
  MAX_IMAGE_UPLOAD_BYTES,
  prepareReceiptImage,
} from '../lib/image';
import {
  buildShopShareUrl,
  getOrCreateWorkspaceId,
  setWorkspaceId,
} from '../lib/workspace';
import type { Language, LedgerEntry, LedgerSummary } from '../types/api';
import { LedgerTrendChart } from './LedgerTrendChart';
import { ListenButton } from './ListenButton';
import { MicButton } from './MicButton';

interface PhotoLedgerTabProps {
  language: Language;
  onLedgerChange?: () => void;
}

const EMPTY_SUMMARY: LedgerSummary = {
  total_sales_inr: 0,
  total_expenses_inr: 0,
  net_profit_inr: 0,
  entry_count: 0,
};

const LEDGER_DEMO_SEEDED_KEY = 'udyamsarathi_ledger_demo_seeded_v1';

function hasSeededDemoFlag(wsId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(`${LEDGER_DEMO_SEEDED_KEY}_${wsId}`) === '1';
  } catch {
    return false;
  }
}

function markDemoSeeded(wsId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LEDGER_DEMO_SEEDED_KEY}_${wsId}`, '1');
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

interface EditDraft {
  item_name: string;
  entry_type: 'sale' | 'expense';
  quantity: string;
  unit_price_inr: string;
}

const EMPTY_MANUAL_DRAFT: EditDraft = {
  item_name: '',
  entry_type: 'expense',
  quantity: '1',
  unit_price_inr: '',
};

export function PhotoLedgerTab({ language, onLedgerChange }: PhotoLedgerTabProps) {
  const t = COPY[language];
  const { speechSupported, isListening, isTranscribing, startListening } = useSpeech(language);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pickSeqRef = useRef(0);

  const [workspaceCode, setWorkspaceCode] = useState<string>(() => getOrCreateWorkspaceId());
  const [workspaceInput, setWorkspaceInput] = useState<string>(() => getOrCreateWorkspaceId());
  const [founderName, setFounderName] = useState('Meena Devi');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [summary, setSummary] = useState<LedgerSummary>(EMPTY_SUMMARY);
  const [lastRawText, setLastRawText] = useState<string>('');
  const [loadingList, setLoadingList] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Voice-to-Ledger state (manual entry uses the unified localized form above)
  const [voiceNote, setVoiceNote] = useState('');
  const [parsingVoice, setParsingVoice] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // 5-second Undo Delete buffer
  const [pendingDelete, setPendingDelete] = useState<{
    entry: LedgerEntry;
    timerId: number;
  } | null>(null);
  const pendingDeleteRef = useRef<{ entry: LedgerEntry; timerId: number } | null>(null);
  pendingDeleteRef.current = pendingDelete;

  useEffect(() => {
    return () => {
      if (pendingDeleteRef.current) {
        window.clearTimeout(pendingDeleteRef.current.timerId);
        void deleteLedgerEntry(pendingDeleteRef.current.entry.id).catch(() => {});
      }
    };
  }, []);

  const applyLedgerState = (nextEntries: LedgerEntry[], nextSummary: LedgerSummary) => {
    setEntries(nextEntries);
    setSummary(nextSummary);
    onLedgerChange?.();
  };

  const [showManualForm, setShowManualForm] = useState(false);
  const [manualDraft, setManualDraft] = useState<EditDraft>(EMPTY_MANUAL_DRAFT);
  const [savingManual, setSavingManual] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingList(true);
    fetchLedger()
      .then(async (res) => {
        if (!active) return;
        if (res.entries.length > 0) {
          markDemoSeeded(workspaceCode);
        } else if (!hasSeededDemoFlag(workspaceCode)) {
          // Pre-seed 2 realistic entries only once per shop code so empty deletes stay empty
          markDemoSeeded(workspaceCode);
          try {
            const seeded = await seedLedgerDemo();
            if (!active) return;
            applyLedgerState(seeded.entries, seeded.summary);
            return;
          } catch {
            // Fall through to empty list if seed fails
          }
        }
        applyLedgerState(res.entries, res.summary);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load ledger');
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [workspaceCode]);

  useEffect(() => {
    if (!scanning) {
      setSlowNotice(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowNotice(true), 3000);
    return () => window.clearTimeout(timer);
  }, [scanning]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFilePick = async (file: File | null) => {
    if (!file) return;
    const seq = ++pickSeqRef.current;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setSelectedFile(null);
    setError(null);
    setSuccessMsg(null);
    setPreparing(true);

    try {
      const prepared = await prepareReceiptImage(file);
      if (pickSeqRef.current !== seq) return;
      setSelectedFile(prepared);
      setPreviewUrl(URL.createObjectURL(prepared));
    } catch (err) {
      if (pickSeqRef.current !== seq) return;
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (err instanceof ImagePreparationError) {
        setError(
          err.code === 'UNSUPPORTED_TYPE'
            ? t.ledger.unsupportedTypeError
            : t.ledger.tooLargeError
        );
      } else {
        setError(t.ledger.tooLargeError);
      }
    } finally {
      if (pickSeqRef.current === seq) {
        setPreparing(false);
      }
    }
  };

  const handleScan = async () => {
    if (!selectedFile) return;
    if (selectedFile.size >= MAX_IMAGE_UPLOAD_BYTES) {
      setError(t.ledger.tooLargeError);
      return;
    }
    setScanning(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await uploadReceiptOCR(selectedFile, founderName, language);
      markDemoSeeded(workspaceCode);
      applyLedgerState(res.entries, res.summary);
      setLastRawText(res.raw_text);
      setSelectedFile(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSuccessMsg(
        `Scanned bill and added ${res.added_entries.length} line item(s). Tap any pencil icon to fix misread numbers.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Receipt scan failed');
    } finally {
      setScanning(false);
    }
  };

  const startEdit = (entry: LedgerEntry) => {
    setEditingId(entry.id);
    setEditDraft({
      item_name: entry.item_name,
      entry_type: entry.entry_type,
      quantity: String(entry.quantity),
      unit_price_inr: String(entry.unit_price_inr),
    });
    setError(null);
    setSuccessMsg(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditDraft(null);
  };

  const saveEdit = async (id: number) => {
    if (!editDraft) return;
    const qty = Number(editDraft.quantity);
    const price = Number(editDraft.unit_price_inr);
    if (!editDraft.item_name.trim() || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) {
      setError('Enter a valid item name, positive quantity, and non-negative unit price.');
      return;
    }
    setSavingEdit(true);
    setError(null);
    try {
      const res = await updateLedgerEntry(id, {
        item_name: editDraft.item_name.trim(),
        entry_type: editDraft.entry_type,
        quantity: qty,
        unit_price_inr: price,
      });
      applyLedgerState(res.entries, res.summary);
      setEditingId(null);
      setEditDraft(null);
      setSuccessMsg('Entry updated and daily profit total recalculated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update entry');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSwitchWorkspace = () => {
    setError(null);
    setSuccessMsg(null);
    try {
      const saved = setWorkspaceId(workspaceInput);
      setWorkspaceCode(saved);
      setWorkspaceInput(saved);
      setSuccessMsg(`Switched to isolated shop ledger: ${saved}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid shop code');
    }
  };

  const handleVoiceLedgerSubmit = async (spokenText?: string) => {
    const text = (spokenText ?? voiceNote).trim();
    if (!text) return;
    setParsingVoice(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await submitVoiceLedger({
        transcript: text,
        founder_name: founderName,
        language_pref: language,
      });
      applyLedgerState(res.entries, res.summary);
      setLastRawText(res.raw_text);
      setVoiceNote('');
      setSuccessMsg(`Added ${res.added_entries.length} entry(ies) from your voice note!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse voice note');
    } finally {
      setParsingVoice(false);
    }
  };

  const recomputeLocalSummary = (list: LedgerEntry[]): LedgerSummary => {
    const sales = list
      .filter((e) => e.entry_type === 'sale')
      .reduce((sum, e) => sum + Number(e.total_inr), 0);
    const expenses = list
      .filter((e) => e.entry_type === 'expense')
      .reduce((sum, e) => sum + Number(e.total_inr), 0);
    return {
      total_sales_inr: Math.round(sales * 100) / 100,
      total_expenses_inr: Math.round(expenses * 100) / 100,
      net_profit_inr: Math.round((sales - expenses) * 100) / 100,
      entry_count: list.length,
    };
  };

  const handleCopyShopLink = async () => {
    try {
      await navigator.clipboard.writeText(buildShopShareUrl(workspaceCode));
      setSuccessMsg(t.extras.ledger.linkCopied);
    } catch {
      setError(buildShopShareUrl(workspaceCode));
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    setSuccessMsg(null);
    const target = entries.find((e) => e.id === id);
    if (!target) return;

    // Flush any previous pending delete immediately
    if (pendingDelete) {
      window.clearTimeout(pendingDelete.timerId);
      void deleteLedgerEntry(pendingDelete.entry.id).catch(() => {});
    }

    const remaining = entries.filter((e) => e.id !== id);
    applyLedgerState(remaining, recomputeLocalSummary(remaining));
    markDemoSeeded(workspaceCode);

    const timerId = window.setTimeout(() => {
      setPendingDelete(null);
      void deleteLedgerEntry(id)
        .then((res) => {
          applyLedgerState(res.entries, res.summary);
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'Delete failed');
          void fetchLedger().then((r) => applyLedgerState(r.entries, r.summary));
        });
    }, 5000);

    setPendingDelete({ entry: target, timerId });
  };

  const handleUndoDelete = () => {
    if (!pendingDelete) return;
    window.clearTimeout(pendingDelete.timerId);
    const restored = [pendingDelete.entry, ...entries].sort((a, b) => b.id - a.id);
    applyLedgerState(restored, recomputeLocalSummary(restored));
    setPendingDelete(null);
  };

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(manualDraft.quantity);
    const price = Number(manualDraft.unit_price_inr);
    if (
      !manualDraft.item_name.trim() ||
      !Number.isFinite(qty) ||
      qty <= 0 ||
      !Number.isFinite(price) ||
      price < 0
    ) {
      setError(t.ledger.manualInvalidError);
      return;
    }
    setSavingManual(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await createLedgerEntry({
        founder_name: founderName.trim() || 'Founder',
        language_pref: language,
        item_name: manualDraft.item_name.trim(),
        entry_type: manualDraft.entry_type,
        quantity: qty,
        unit_price_inr: price,
      });
      markDemoSeeded(workspaceCode);
      applyLedgerState(res.entries, res.summary);
      setManualDraft(EMPTY_MANUAL_DRAFT);
      setShowManualForm(false);
      setSuccessMsg(t.ledger.manualAddedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add entry');
    } finally {
      setSavingManual(false);
    }
  };

  const handleExportCSV = () => {
    if (entries.length === 0) return;
    const header = ['id', 'founder_name', 'item_name', 'entry_type', 'quantity', 'unit_price_inr', 'total_inr', 'created_at'];
    const escapeCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = entries.map((e) =>
      [e.id, e.founder_name, e.item_name, e.entry_type, e.quantity, e.unit_price_inr, e.total_inr, e.created_at]
        .map(escapeCell)
        .join(',')
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'udyamsarathi-ledger.csv';
    link.click();
    URL.revokeObjectURL(url);
    setSuccessMsg('Exported ledger to udyamsarathi-ledger.csv.');
  };

  const totalVolume = Math.max(1, summary.total_sales_inr + summary.total_expenses_inr);
  const salesPct = Math.round((summary.total_sales_inr / totalVolume) * 100);
  const expensePct = 100 - salesPct;

  return (
    <div className="space-y-6">
      {/* Isolated Shop Code Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
          <Store className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            {t.extras.ledger.shopCode}:
          </span>
          <code className="font-mono font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded">
            {workspaceCode}
          </code>
          <button
            type="button"
            onClick={() => void handleCopyShopLink()}
            className="min-h-[32px] px-2.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-900 dark:text-emerald-200 inline-flex items-center gap-1 hover:bg-emerald-100"
          >
            <Copy className="h-3 w-3" />
            <span>{t.extras.ledger.copyLinkBtn}</span>
          </button>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={workspaceInput}
            onChange={(e) => setWorkspaceInput(e.target.value)}
            aria-label={t.extras.ledger.shopCode}
            placeholder="MEENA-4829"
            className="w-36 sm:w-44 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs font-mono uppercase text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={handleSwitchWorkspace}
            className="min-h-[38px] px-3 rounded-lg bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-600 text-white text-xs font-semibold transition-colors"
          >
            {t.extras.ledger.switchBtn}
          </button>
        </div>
      </div>

      {/* Undo Delete Toast */}
      {pendingDelete && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/70 px-4 py-3 flex items-center justify-between gap-3 text-sm text-amber-950 dark:text-amber-100 shadow-sm"
        >
          <span>
            {t.extras.ledger.deletedUndoPrompt} <strong>{pendingDelete.entry.item_name}</strong>
          </span>
          <button
            type="button"
            onClick={handleUndoDelete}
            className="min-h-[36px] px-3 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span>{t.extras.ledger.undoBtn}</span>
          </button>
        </div>
      )}

      {/* Daily Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            <TrendingUp className="h-4 w-4" />
            <span>{t.ledger.revenue}</span>
          </div>
          <p className="mt-1.5 text-2xl font-bold text-emerald-950 dark:text-emerald-100">
            {formatINR(summary.total_sales_inr)}
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-300">
            <TrendingDown className="h-4 w-4" />
            <span>{t.ledger.expenses}</span>
          </div>
          <p className="mt-1.5 text-2xl font-bold text-amber-950 dark:text-amber-100">
            {formatINR(summary.total_expenses_inr)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
            <Wallet className="h-4 w-4" />
            <span>
              {t.ledger.netProfit} ({summary.entry_count} {t.ledger.entriesCount})
            </span>
          </div>
          <p
            className={`mt-1.5 text-2xl font-bold ${
              summary.net_profit_inr < 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-emerald-800 dark:text-emerald-400'
            }`}
          >
            {formatINR(summary.net_profit_inr)}
          </p>
        </div>
      </div>

      {/* Compact Sales vs Expense Bar */}
      {summary.entry_count > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400">
            <span>Sales ({salesPct}%)</span>
            <span>Expenses ({expensePct}%)</span>
          </div>
          <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
            <div
              className="bg-emerald-600 transition-all duration-300"
              style={{ width: `${salesPct}%` }}
            />
            <div
              className="bg-amber-500 transition-all duration-300"
              style={{ width: `${expensePct}%` }}
            />
          </div>
        </div>
      )}

      {/* 7-Day Trend SVG Chart + Date Grouping Chips */}
      {entries.length > 0 && (
        <div className="space-y-3">
          <LedgerTrendChart entries={entries} language={language} />
          {(() => {
            const todayKey = new Date().toISOString().slice(0, 10);
            const yest = new Date();
            yest.setDate(yest.getDate() - 1);
            const yestKey = yest.toISOString().slice(0, 10);
            const todayCount = entries.filter((e) => (e.created_at || '').slice(0, 10) === todayKey).length;
            const yestCount = entries.filter((e) => (e.created_at || '').slice(0, 10) === yestKey).length;
            const earlierCount = entries.length - todayCount - yestCount;
            return (
              <div className="flex flex-wrap gap-2 text-xs font-semibold">
                <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3 py-1 text-emerald-900 dark:text-emerald-200">
                  {t.extras.ledger.today}: {todayCount}
                </span>
                <span className="rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1 text-slate-700 dark:text-slate-300">
                  {t.extras.ledger.yesterday}: {yestCount}
                </span>
                <span className="rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1 text-slate-700 dark:text-slate-300">
                  {t.extras.ledger.earlier}: {earlierCount}
                </span>
              </div>
            );
          })()}
        </div>
      )}

      {/* Upload / Camera Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ReceiptText className="h-6 w-6 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>{t.ledger.title}</span>
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.ledger.subtitle}
            </p>
          </div>
          <ListenButton
            text={`${t.ledger.title}. ${t.ledger.subtitle}`}
            language={language}
            label={t.extras.readInstructions}
          />
        </div>

        <label className="block max-w-xs space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <span>{t.ledger.founderLabel}</span>
          <input
            type="text"
            value={founderName}
            onChange={(e) => setFounderName(e.target.value)}
            className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 font-normal text-slate-900 dark:text-slate-100"
          />
        </label>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = e.dataTransfer.files?.[0] ?? null;
            void handleFilePick(dropped);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
            dragActive
              ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-emerald-500'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="hidden"
            onChange={(e) => void handleFilePick(e.target.files?.[0] ?? null)}
          />
          {preparing ? (
            <div className="space-y-2 py-6 flex flex-col items-center justify-center text-emerald-700 dark:text-emerald-400">
              <Loader2 className="h-7 w-7 animate-spin" />
              <p className="text-sm font-medium">{t.ledger.compressing}</p>
            </div>
          ) : previewUrl ? (
            <div className="space-y-3">
              <img
                src={previewUrl}
                alt="Receipt preview"
                className="mx-auto max-h-56 rounded-xl object-contain border border-slate-200 dark:border-slate-700"
              />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300 truncate">
                {selectedFile?.name}
              </p>
            </div>
          ) : (
            <div className="space-y-2 py-4">
              <div className="mx-auto h-14 w-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                <Camera className="h-7 w-7" />
              </div>
              <p className="text-base font-semibold text-slate-900 dark:text-white">
                {t.ledger.uploadTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.ledger.uploadHint}</p>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={handleScan}
            disabled={!selectedFile || scanning || preparing}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-semibold px-6 transition-colors"
          >
            {scanning ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>{slowNotice ? 'Reading bill... (waking up Vision AI)' : t.ledger.scanning}</span>
              </>
            ) : (
              <>
                <Camera className="h-5 w-5" />
                <span>{t.ledger.scanBtn}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowManualForm((prev) => !prev);
              setError(null);
            }}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-700 dark:border-emerald-500 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 font-semibold px-5 transition-colors"
          >
            <Plus className="h-4 w-4" />
            <span>{t.ledger.manualAddToggle}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            disabled={entries.length === 0}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-900 dark:text-slate-100 font-semibold px-5 transition-colors"
          >
            <Download className="h-4 w-4" />
            <span>{t.ledger.exportCsvBtn}</span>
          </button>
        </div>

        {showManualForm && (
          <form
            onSubmit={(e) => void handleCreateManual(e)}
            className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/30 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {t.ledger.manualAddTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowManualForm(false)}
                aria-label="Close manual entry form"
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                value={manualDraft.item_name}
                onChange={(e) =>
                  setManualDraft({ ...manualDraft, item_name: e.target.value })
                }
                placeholder={t.ledger.manualItemPlaceholder}
                aria-label={t.ledger.table.item}
                className="lg:col-span-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
              />
              <select
                value={manualDraft.entry_type}
                onChange={(e) =>
                  setManualDraft({
                    ...manualDraft,
                    entry_type: e.target.value as 'sale' | 'expense',
                  })
                }
                aria-label={t.ledger.table.type}
                className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                <option value="expense">{t.ledger.table.expense}</option>
                <option value="sale">{t.ledger.table.sale}</option>
              </select>
              <input
                type="number"
                min="0.01"
                step="any"
                value={manualDraft.quantity}
                onChange={(e) =>
                  setManualDraft({ ...manualDraft, quantity: e.target.value })
                }
                placeholder={t.ledger.table.qty}
                aria-label={t.ledger.table.qty}
                className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
              />
              <input
                type="number"
                min="0"
                step="any"
                value={manualDraft.unit_price_inr}
                onChange={(e) =>
                  setManualDraft({ ...manualDraft, unit_price_inr: e.target.value })
                }
                placeholder={`${t.ledger.table.unitPrice} (₹)`}
                aria-label={t.ledger.table.unitPrice}
                className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.ledger.table.total}:{' '}
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {formatINR(
                    (Number(manualDraft.quantity) || 0) *
                      (Number(manualDraft.unit_price_inr) || 0)
                  )}
                </span>
              </p>
              <button
                type="submit"
                disabled={savingManual}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold px-5 transition-colors"
              >
                {savingManual ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{t.ledger.manualSavingBtn}</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    <span>{t.ledger.manualSaveBtn}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {lastRawText && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs">
            <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t.ledger.rawOcrTitle}
            </p>
            <p className="font-mono text-slate-600 dark:text-slate-400 whitespace-pre-wrap break-words">
              {lastRawText}
            </p>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/60 p-4 text-sm text-red-900 dark:text-red-200"
          >
            {error}
          </div>
        )}

        {successMsg && !error && (
          <div
            role="status"
            className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-2.5 text-sm font-medium text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}
      </section>

      {/* Voice-to-Ledger Card */}
      <section className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              {t.extras.ledger.voiceTitle}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {t.extras.ledger.voiceSubtitle}
            </p>
          </div>
          <MicButton
            language={language}
            isListening={isListening}
            isTranscribing={isTranscribing}
            supported={speechSupported}
            compact
            onClick={() =>
              startListening((transcript) => {
                setVoiceNote(transcript);
                void handleVoiceLedgerSubmit(transcript);
              })
            }
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={voiceNote}
            onChange={(e) => setVoiceNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleVoiceLedgerSubmit();
            }}
            placeholder={t.extras.ledger.voicePlaceholder}
            aria-label={t.extras.ledger.voiceTitle}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            disabled={!voiceNote.trim() || parsingVoice}
            onClick={() => void handleVoiceLedgerSubmit()}
            className="min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
          >
            {parsingVoice ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            <span>{t.extras.ledger.parseSaveBtn}</span>
          </button>
        </div>
      </section>

      {/* Entries Section: Mobile Cards + Desktop Table */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm">
        {loadingList ? (
          <div className="py-10 flex items-center justify-center gap-2 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Loading ledger...</span>
          </div>
        ) : entries.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.ledger.emptyState}
          </p>
        ) : (
          <>
            {/* Mobile Card List (zero horizontal scroll at 390px) */}
            <div className="md:hidden space-y-3">
              {entries.map((entry) => {
                const isEditing = editingId === entry.id && editDraft !== null;
                return (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950 p-3.5 space-y-2.5"
                  >
                    {isEditing && editDraft ? (
                      <div className="space-y-2.5">
                        <input
                          type="text"
                          value={editDraft.item_name}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, item_name: e.target.value })
                          }
                          aria-label="Edit item name"
                          className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                        />
                        <div className="grid grid-cols-3 gap-2">
                          <select
                            value={editDraft.entry_type}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                entry_type: e.target.value as 'sale' | 'expense',
                              })
                            }
                            aria-label="Edit entry type"
                            className="min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs font-semibold"
                          >
                            <option value="sale">{t.ledger.table.sale}</option>
                            <option value="expense">{t.ledger.table.expense}</option>
                          </select>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={editDraft.quantity}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, quantity: e.target.value })
                            }
                            aria-label="Edit quantity"
                            className="min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-sm"
                          />
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={editDraft.unit_price_inr}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, unit_price_inr: e.target.value })
                            }
                            aria-label="Edit unit price"
                            className="min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-sm"
                          />
                        </div>
                        <div className="flex gap-2 justify-end">
                          <button
                            type="button"
                            onClick={cancelEdit}
                            className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <X className="h-3.5 w-3.5" /> Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => void saveEdit(entry.id)}
                            className="min-h-[40px] px-3 rounded-lg bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" /> Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-slate-900 dark:text-white break-words">
                              {entry.item_name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {entry.founder_name}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              entry.entry_type === 'sale'
                                ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
                                : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'
                            }`}
                          >
                            {entry.entry_type === 'sale'
                              ? t.ledger.table.sale
                              : t.ledger.table.expense}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                          <span>
                            {entry.quantity} × {formatINR(entry.unit_price_inr)}
                          </span>
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {formatINR(entry.total_inr)}
                          </span>
                        </div>
                        <div className="flex justify-end gap-1 pt-1">
                          <button
                            type="button"
                            onClick={() => startEdit(entry)}
                            aria-label={`Edit ${entry.item_name}`}
                            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-300 dark:hover:bg-emerald-950/60"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(entry.id)}
                            aria-label={`${t.ledger.table.action} ${entry.item_name}`}
                            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:text-red-700 hover:bg-red-50 dark:text-slate-300 dark:hover:bg-red-950/60"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                    <th className="py-3 pr-4 font-semibold">{t.ledger.table.item}</th>
                    <th className="py-3 pr-4 font-semibold">{t.ledger.table.type}</th>
                    <th className="py-3 pr-4 font-semibold text-right">{t.ledger.table.qty}</th>
                    <th className="py-3 pr-4 font-semibold text-right">{t.ledger.table.unitPrice}</th>
                    <th className="py-3 pr-4 font-semibold text-right">{t.ledger.table.total}</th>
                    <th className="py-3 font-semibold text-right">{t.ledger.table.action}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {entries.map((entry) => {
                    const isEditing = editingId === entry.id && editDraft !== null;
                    return (
                      <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        {isEditing && editDraft ? (
                          <>
                            <td className="py-2 pr-3">
                              <input
                                type="text"
                                value={editDraft.item_name}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, item_name: e.target.value })
                                }
                                aria-label="Edit item name"
                                className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                              />
                            </td>
                            <td className="py-2 pr-3">
                              <select
                                value={editDraft.entry_type}
                                onChange={(e) =>
                                  setEditDraft({
                                    ...editDraft,
                                    entry_type: e.target.value as 'sale' | 'expense',
                                  })
                                }
                                aria-label="Edit entry type"
                                className="min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs font-semibold"
                              >
                                <option value="sale">{t.ledger.table.sale}</option>
                                <option value="expense">{t.ledger.table.expense}</option>
                              </select>
                            </td>
                            <td className="py-2 pr-3 text-right">
                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                value={editDraft.quantity}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, quantity: e.target.value })
                                }
                                aria-label="Edit quantity"
                                className="w-20 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-right text-sm"
                              />
                            </td>
                            <td className="py-2 pr-3 text-right">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={editDraft.unit_price_inr}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, unit_price_inr: e.target.value })
                                }
                                aria-label="Edit unit price"
                                className="w-24 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-right text-sm"
                              />
                            </td>
                            <td className="py-2 pr-3 text-right font-semibold text-slate-900 dark:text-white">
                              {formatINR(
                                (Number(editDraft.quantity) || 0) *
                                  (Number(editDraft.unit_price_inr) || 0)
                              )}
                            </td>
                            <td className="py-2 text-right whitespace-nowrap">
                              <button
                                type="button"
                                disabled={savingEdit}
                                onClick={() => void saveEdit(entry.id)}
                                aria-label="Save changes"
                                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-emerald-700 text-white mr-1 disabled:opacity-50"
                              >
                                <Check className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={cancelEdit}
                                aria-label="Cancel edit"
                                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                              {entry.item_name}
                              <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
                                {entry.founder_name}
                              </div>
                            </td>
                            <td className="py-3 pr-4">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                  entry.entry_type === 'sale'
                                    ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
                                    : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'
                                }`}
                              >
                                {entry.entry_type === 'sale'
                                  ? t.ledger.table.sale
                                  : t.ledger.table.expense}
                              </span>
                            </td>
                            <td className="py-3 pr-4 text-right text-slate-700 dark:text-slate-300">
                              {entry.quantity}
                            </td>
                            <td className="py-3 pr-4 text-right text-slate-700 dark:text-slate-300">
                              {formatINR(entry.unit_price_inr)}
                            </td>
                            <td className="py-3 pr-4 text-right font-semibold text-slate-900 dark:text-white">
                              {formatINR(entry.total_inr)}
                            </td>
                            <td className="py-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => startEdit(entry)}
                                aria-label={`Edit ${entry.item_name}`}
                                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 mr-1 transition-colors"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(entry.id)}
                                aria-label={`${t.ledger.table.action} ${entry.item_name}`}
                                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
