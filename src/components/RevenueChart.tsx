import { useState } from 'react';
import { Table, ChartLineUp } from '@phosphor-icons/react';
import type { SystemSettings } from '../types';
import { formatMoney } from '../utils/format';

interface Point {
  date: string;
  label: string;
  revenue: number;
  profit: number;
  orders: number;
}

interface RevenueChartProps {
  data: Point[];
  darkMode: boolean;
  settings: SystemSettings;
}

export function RevenueChart({ data, darkMode, settings }: RevenueChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const width = 680;
  const height = 220;
  const pad = { top: 18, right: 16, bottom: 30, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(100, ...data.map((d) => d.revenue));
  const yMax = Math.ceil(maxVal / 250) * 250;

  const xFor = (i: number) =>
    data.length <= 1 ? pad.left + plotW / 2 : pad.left + (i / (data.length - 1)) * plotW;
  const yFor = (val: number) => pad.top + plotH - (val / yMax) * plotH;

  const revPoints = data.map((d, i) => `${xFor(i)},${yFor(d.revenue)}`).join(' ');
  const profitPoints = data.map((d, i) => `${xFor(i)},${yFor(d.profit)}`).join(' ');
  const areaPoints = `${pad.left},${pad.top + plotH} ${revPoints} ${xFor(data.length - 1)},${pad.top + plotH}`;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));
  const active = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text)]">14-Day Revenue & Gross Profit</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Solid line: Revenue · Dashed line: Gross Profit
          </p>
        </div>
        <div className="flex items-center gap-3">
          {active ? (
            <div className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 text-xs">
              <span className="font-medium text-[var(--text)]">{active.date}</span>
              <span className="mx-1.5 text-[var(--text-muted)]">|</span>
              <span className="font-mono-num text-emerald-600 dark:text-emerald-400">
                Rev {formatMoney(active.revenue, settings)}
              </span>
              <span className="mx-1.5 text-[var(--text-muted)]">·</span>
              <span className="font-mono-num text-sky-600 dark:text-sky-400">
                Profit {formatMoney(active.profit, settings)}
              </span>
              <span className="mx-1.5 text-[var(--text-muted)]">·</span>
              <span>{active.orders} ord</span>
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => setShowTable((s) => !s)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text)] transition-colors hover:bg-slate-200 dark:hover:bg-slate-700"
            aria-label={showTable ? 'Switch to chart view' : 'Switch to data table view'}
          >
            {showTable ? <ChartLineUp size={14} aria-hidden="true" /> : <Table size={14} aria-hidden="true" />}
            {showTable ? 'Chart' : 'Table'}
          </button>
        </div>
      </div>

      {showTable ? (
        <div className="max-h-56 overflow-auto rounded border border-[var(--border)]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <tr>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 text-right font-medium">Orders</th>
                <th className="px-3 py-2 text-right font-medium">Revenue</th>
                <th className="px-3 py-2 text-right font-medium">Gross Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {data.map((row) => (
                <tr key={row.date}>
                  <td className="font-mono-num px-3 py-1.5">{row.date}</td>
                  <td className="font-mono-num px-3 py-1.5 text-right">{row.orders}</td>
                  <td className="font-mono-num px-3 py-1.5 text-right">{formatMoney(row.revenue, settings)}</td>
                  <td className="font-mono-num px-3 py-1.5 text-right">{formatMoney(row.profit, settings)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-56 w-full min-w-[460px]"
            role="img"
            aria-label="14-day revenue and gross profit line chart"
          >
            {yTicks.map((tick) => {
              const y = yFor(tick);
              return (
                <g key={tick}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={width - pad.right}
                    y2={y}
                    stroke={darkMode ? '#1F2937' : '#E2E8F0'}
                    strokeWidth="1"
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="10"
                    fill={darkMode ? '#94A3B8' : '#64748B'}
                  >
                    {formatMoney(tick, settings, true)}
                  </text>
                </g>
              );
            })}

            <polygon
              points={areaPoints}
              fill={darkMode ? 'rgba(16, 185, 129, 0.14)' : 'rgba(5, 150, 105, 0.12)'}
            />

            <polyline
              fill="none"
              stroke={darkMode ? '#10B981' : '#059669'}
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={revPoints}
            />

            <polyline
              fill="none"
              stroke={darkMode ? '#38BDF8' : '#0284C7'}
              strokeWidth="2"
              strokeDasharray="5 4"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={profitPoints}
            />

            {data.map((d, i) => {
              const cx = xFor(i);
              const cyRev = yFor(d.revenue);
              const cyProf = yFor(d.profit);
              const isHover = hoveredIdx === i;
              return (
                <g
                  key={d.date}
                  tabIndex={0}
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onFocus={() => setHoveredIdx(i)}
                  onBlur={() => setHoveredIdx(null)}
                  aria-label={`${d.date}: Revenue ${formatMoney(d.revenue, settings)}, Profit ${formatMoney(d.profit, settings)}`}
                  className="cursor-pointer outline-none"
                >
                  <rect
                    x={cx - plotW / data.length / 2}
                    y={pad.top}
                    width={plotW / data.length}
                    height={plotH}
                    fill="transparent"
                  />
                  {isHover ? (
                    <line
                      x1={cx}
                      y1={pad.top}
                      x2={cx}
                      y2={pad.top + plotH}
                      stroke={darkMode ? '#475569' : '#94A3B8'}
                      strokeDasharray="3 3"
                    />
                  ) : null}
                  <circle cx={cx} cy={cyRev} r={isHover ? 5 : 3} fill={darkMode ? '#10B981' : '#059669'} />
                  <circle cx={cx} cy={cyProf} r={isHover ? 4.5 : 2.5} fill={darkMode ? '#38BDF8' : '#0284C7'} />
                  {i % 2 === 0 || i === data.length - 1 ? (
                    <text
                      x={cx}
                      y={height - 8}
                      textAnchor="middle"
                      fontSize="10"
                      fill={darkMode ? '#94A3B8' : '#64748B'}
                    >
                      {d.label}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
