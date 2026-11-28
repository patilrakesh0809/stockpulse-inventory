import { useEffect, useRef, useState } from 'react';
import { Printer, X, Camera, Barcode } from '@phosphor-icons/react';
import type { Product, SystemSettings } from '../types';
import { formatMoney } from '../utils/format';

/**
 * Deterministic visual Code-128-style bar pattern SVG from a SKU or barcode string.
 */
function BarcodeSvg({ code }: { code: string }) {
  const text = (code || '000000').trim();
  // Build deterministic bar widths from character codes with start/stop guards
  const bars: number[] = [2, 1, 1, 2, 1, 2]; // start guard
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    bars.push(1, ((ch >> 5) & 3) + 1, 1, ((ch >> 2) & 3) + 1, 1, (ch & 1) + 1);
  }
  bars.push(2, 1, 1, 1, 2, 2); // stop guard

  let x = 8;
  const rects: Array<{ x: number; w: number }> = [];
  for (let i = 0; i < bars.length; i++) {
    const w = bars[i];
    if (i % 2 === 0) rects.push({ x, w });
    x += w;
  }
  const totalW = x + 8;

  return (
    <svg viewBox={`0 0 ${totalW} 44`} className="h-11 w-full max-w-[200px]" aria-label={`Barcode for ${text}`}>
      <rect x="0" y="0" width={totalW} height="44" fill="#FFFFFF" />
      {rects.map((r, idx) => (
        <rect key={idx} x={r.x} y="4" width={r.w} height="30" fill="#0F172A" />
      ))}
      <text
        x={totalW / 2}
        y="42"
        textAnchor="middle"
        fontSize="7.5"
        fontFamily="JetBrains Mono, monospace"
        fill="#0F172A"
      >
        {text}
      </text>
    </svg>
  );
}

export function BarcodeLabelsModal({
  products,
  settings,
  onClose,
}: {
  products: Product[];
  settings: SystemSettings;
  onClose: () => void;
}) {
  const [copies, setCopies] = useState(1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Printable Barcode Labels"
    >
      <div className="print-only-area max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div>
            <h3 className="text-base font-bold text-[var(--text)]">Printable SKU Label Sheet</h3>
            <p className="text-xs text-[var(--text-muted)]">
              {products.length} SKU(s) selected · Ready for thermal or A4 label printing
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              Copies/SKU
              <input
                type="number"
                min={1}
                max={10}
                value={copies}
                onChange={(e) => setCopies(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                className="font-mono-num w-14 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text)]"
              />
            </label>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Printer size={14} aria-hidden="true" />
              Print Labels
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close labels modal"
              className="cursor-pointer rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
          {products.flatMap((p) =>
            Array.from({ length: copies }).map((_, idx) => (
              <div
                key={`${p.id}-${idx}`}
                className="flex flex-col items-center rounded border border-slate-300 bg-white p-3 text-slate-900"
              >
                <p className="line-clamp-1 w-full text-center text-xs font-bold">{p.name}</p>
                <div className="my-1.5">
                  <BarcodeSvg code={p.barcode || p.sku} />
                </div>
                <div className="flex w-full items-center justify-between border-t border-slate-200 pt-1.5 text-[11px]">
                  <span className="font-mono-num font-semibold">{p.sku}</span>
                  <span className="font-mono-num font-bold">{formatMoney(p.unit_price, settings)}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Camera Barcode Scanner using the browser BarcodeDetector API with a manual/quick-test fallback.
 */
export function CameraScannerModal({
  sampleCodes,
  onDetected,
  onClose,
}: {
  sampleCodes: Array<{ sku: string; barcode: string; name: string }>;
  onDetected: (code: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<'starting' | 'active' | 'unsupported'>('starting');
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;

    async function initCamera() {
      const Detector = (window as unknown as { BarcodeDetector?: new (opts?: unknown) => { detect: (v: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
      if (!Detector || !navigator.mediaDevices?.getUserMedia) {
        setStatus('unsupported');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setStatus('active');
        const detector = new Detector({ formats: ['ean_13', 'code_128', 'qr_code', 'upc_a'] });
        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const found = await detector.detect(videoRef.current);
            if (found.length > 0 && found[0].rawValue) {
              onDetected(found[0].rawValue);
              return;
            }
          } catch {
            // keep scanning
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        setStatus('unsupported');
      }
    }

    void initCamera();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onDetected]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Barcode Scanner"
    >
      <div className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
            <Camera size={18} aria-hidden="true" />
            Barcode / QR Scanner
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="cursor-pointer rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-3 overflow-hidden rounded-md border border-[var(--border)] bg-slate-950">
          {status === 'active' ? (
            <video ref={videoRef} className="h-48 w-full object-cover" muted playsInline />
          ) : (
            <div className="flex h-36 flex-col items-center justify-center p-4 text-center text-xs text-slate-300">
              <Barcode size={28} className="mb-2 opacity-80" />
              {status === 'starting'
                ? 'Requesting camera access...'
                : 'Camera or BarcodeDetector API unavailable on this device. Enter a SKU/barcode or pick a quick-scan sample below.'}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualCode.trim()) onDetected(manualCode.trim());
          }}
          className="mt-3 flex gap-2"
        >
          <input
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Enter barcode or SKU..."
            aria-label="Enter barcode or SKU"
            className="flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
          />
          <button
            type="submit"
            className="cursor-pointer rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            Lookup
          </button>
        </form>

        {sampleCodes.length > 0 ? (
          <div className="mt-3 border-t border-[var(--border)] pt-3">
            <p className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">Quick simulate scan:</p>
            <div className="flex flex-wrap gap-1.5">
              {sampleCodes.slice(0, 4).map((s) => (
                <button
                  key={s.sku}
                  type="button"
                  onClick={() => onDetected(s.barcode || s.sku)}
                  className="font-mono-num cursor-pointer rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 text-[11px] text-[var(--text)] hover:border-emerald-600"
                >
                  {s.sku}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
