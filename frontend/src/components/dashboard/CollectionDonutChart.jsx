import React from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { formatINR } from '../../lib/format.js';

export function CollectionDonutChart({
  verifiedUpiPaise = 0,
  cashPaise = 0,
  externalUpiPaise = 0,
  estimatedGiftValuePaise = 0,
  totalGiftItems = 0,
}) {
  const totalMoney = Number(verifiedUpiPaise) + Number(cashPaise) + Number(externalUpiPaise);

  const slices = [
    { name: 'Verified UPI (Razorpay)', value: Number(verifiedUpiPaise || 0), color: '#800020' },
    { name: 'Confirmed Cash', value: Number(cashPaise || 0), color: '#F4B942' },
    ...(Number(externalUpiPaise) > 0
      ? [{ name: 'External Manual UPI', value: Number(externalUpiPaise), color: '#B45309' }]
      : []),
  ].filter((s) => s.value > 0);

  const chartData = slices.length > 0 ? slices : [{ name: 'No Monetary Entries', value: 1, color: '#E8DED1' }];

  const pct = (val) => (totalMoney > 0 ? `${((val / totalMoney) * 100).toFixed(1)}%` : '0.0%');

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row items-center gap-6">
        <div className="relative w-44 h-44 shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                cx="50%"
                cy="50%"
                innerRadius={56}
                outerRadius={80}
                paddingAngle={2}
                dataKey="value"
                stroke="none"
              >
                {chartData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                formatter={(v) => (totalMoney > 0 ? formatINR(v) : '₹0')}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E8DED1',
                  borderRadius: '12px',
                  fontSize: '13px',
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-2">
            <span className="text-[17px] font-extrabold text-ink-primary tabular-nums leading-tight">
              {formatINR(totalMoney)}
            </span>
            <span className="text-[11px] font-medium text-ink-secondary mt-0.5">Monetary Total</span>
          </div>
        </div>

        <div className="flex-1 w-full space-y-3.5">
          <div className="flex items-center justify-between gap-2 text-sm">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-3.5 h-3.5 rounded bg-maroon-primary shrink-0" />
              <span className="text-ink-primary font-medium truncate">Verified UPI</span>
            </div>
            <div className="text-right tabular-nums shrink-0">
              <span className="font-bold text-ink-primary">{formatINR(verifiedUpiPaise)}</span>
              <span className="text-xs text-ink-secondary ml-1.5">({pct(verifiedUpiPaise)})</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-sm">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-3.5 h-3.5 rounded bg-gold-yellow shrink-0" />
              <span className="text-ink-primary font-medium truncate">Confirmed Cash</span>
            </div>
            <div className="text-right tabular-nums shrink-0">
              <span className="font-bold text-ink-primary">{formatINR(cashPaise)}</span>
              <span className="text-xs text-ink-secondary ml-1.5">({pct(cashPaise)})</span>
            </div>
          </div>

          {Number(externalUpiPaise) > 0 && (
            <div className="flex items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-3.5 h-3.5 rounded bg-amber-700 shrink-0" />
                <span className="text-ink-primary font-medium truncate">External UPI</span>
              </div>
              <div className="text-right tabular-nums shrink-0">
                <span className="font-bold text-ink-primary">{formatINR(externalUpiPaise)}</span>
                <span className="text-xs text-ink-secondary ml-1.5">({pct(externalUpiPaise)})</span>
              </div>
            </div>
          )}

          {/* Gifts & Estimated Value Strictly Separated from Money */}
          <div className="pt-3 border-t border-ivory-border flex items-center justify-between gap-2 text-xs">
            <span className="text-ink-secondary font-medium">
              Gifts & Seer Varisai ({totalGiftItems} items, separate)
            </span>
            <span className="font-bold text-maroon-primary tabular-nums">
              Est. {formatINR(estimatedGiftValuePaise)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
