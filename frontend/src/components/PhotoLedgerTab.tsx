import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Loader2,
  ReceiptText,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  deleteLedgerEntry,
  fetchLedger,
  formatINR,
  uploadReceiptOCR,
} from '../lib/api';
import { COPY } from '../lib/i18n';
import {
  ImagePreparationError,
  MAX_IMAGE_UPLOAD_BYTES,
  prepareReceiptImage,
} from '../lib/image';
import type { Language, LedgerEntry, LedgerSummary } from '../types/api';

interface PhotoLedgerTabProps {
  language: Language;
}

const EMPTY_SUMMARY: LedgerSummary = {
  total_sales_inr: 0,
  total_expenses_inr: 0,
  net_profit_inr: 0,
  entry_count: 0,
};

export function PhotoLedgerTab({ language }: PhotoLedgerTabProps) {
  const t = COPY[language];
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pickSeqRef = useRef(0);

  const [founderName, setFounderName] = useState('Founder');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [summary, setSummary] = useState<LedgerSummary>(EMPTY_SUMMARY);
  const [lastRawText, setLastRawText] = useState<string>('');
  const [loadingList, setLoadingList] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingList(true);
    fetchLedger()
      .then((res) => {
        if (!active) return;
        setEntries(res.entries);
        setSummary(res.summary);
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
  }, []);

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
    try {
      const res = await uploadReceiptOCR(selectedFile, founderName, language);
      setEntries(res.entries);
      setSummary(res.summary);
      setLastRawText(res.raw_text);
      setSelectedFile(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Receipt scan failed');
    } finally {
      setScanning(false);
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      const res = await deleteLedgerEntry(id);
      setEntries(res.entries);
      setSummary(res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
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
  };

  return (
    <div className="space-y-6">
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

      {/* Upload / Camera Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ReceiptText className="h-6 w-6 text-emerald-700 dark:text-emerald-400" />
            {t.ledger.title}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.ledger.subtitle}
          </p>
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
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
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

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleScan}
            disabled={!selectedFile || scanning || preparing}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-semibold px-6 transition-colors"
          >
            {scanning ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>{t.ledger.scanning}</span>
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
            onClick={handleExportCSV}
            disabled={entries.length === 0}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-900 dark:text-slate-100 font-semibold px-5 transition-colors"
          >
            <Download className="h-4 w-4" />
            <span>{t.ledger.exportCsvBtn}</span>
          </button>
        </div>

        {lastRawText && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs">
            <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t.ledger.rawOcrTitle}
            </p>
            <p className="font-mono text-slate-600 dark:text-slate-400 whitespace-pre-wrap">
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
      </section>

      {/* Entries Table */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm overflow-hidden">
        {loadingList ? (
          <div className="py-10 flex items-center justify-center gap-2 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Loading...</span>
          </div>
        ) : entries.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.ledger.emptyState}
          </p>
        ) : (
          <div className="overflow-x-auto">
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
                {entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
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
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDelete(entry.id)}
                        aria-label={`${t.ledger.table.action} ${entry.item_name}`}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
