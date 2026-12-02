import React from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { formatINR, formatShortLakhs } from '../../lib/format.js';

export function MonthlyTrendChart({ data = [] }) {
  const safeData =
    data.length > 0
      ? data
      : [
          { month: 'Aug', totalMoneyPaise: 0 },
          { month: 'Sep', totalMoneyPaise: 0 },
          { month: 'Oct', totalMoneyPaise: 0 },
          { month: 'Nov', totalMoneyPaise: 0 },
        ];

  return (
    <div className="w-full h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={safeData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EFE6DA" />
          <XAxis
            dataKey="month"
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#746A65', fontSize: 12, fontWeight: 500 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => formatShortLakhs(v)}
            tick={{ fill: '#746A65', fontSize: 11 }}
          />
          <Tooltip
            formatter={(val) => [formatINR(val), 'Monetary Contributions']}
            contentStyle={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E8DED1',
              borderRadius: '12px',
              fontSize: '13px',
            }}
          />
          <Bar dataKey="totalMoneyPaise" fill="#F4B942" radius={[8, 8, 2, 2]} maxBarSize={38} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
