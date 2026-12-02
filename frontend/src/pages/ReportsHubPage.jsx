import React, { useEffect, useState } from 'react';
import { FileDown, FileSpreadsheet, BarChart3 } from 'lucide-react';
import { Card, Button, Select } from '../components/ui/index.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { apiRequest, downloadApiFile } from '../lib/api.js';
import { formatINR } from '../lib/format.js';

export default function ReportsHubPage() {
  const { activeOrgId } = useAuth();
  const { toast } = useToast();
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [year, setYear] = useState(new Date().getFullYear());
  const [periodMonths, setPeriodMonths] = useState([]);

  useEffect(() => {
    if (!activeOrgId) return;
    apiRequest(`/events?organizationId=${activeOrgId}`)
      .then((res) => {
        setEvents(res.events || []);
        if (res.events?.[0]) setSelectedEventId(res.events[0].eventId);
      })
      .catch(() => {});
  }, [activeOrgId]);

  useEffect(() => {
    if (!activeOrgId) return;
    apiRequest(`/reports/summary/period?organizationId=${activeOrgId}&year=${year}`)
      .then((res) => setPeriodMonths(res.months || []))
      .catch(() => {});
  }, [activeOrgId, year]);

  const exportFile = async (format, type = 'detailed', lang = 'bilingual') => {
    if (!selectedEventId) return;
    try {
      if (format === 'pdf') {
        await downloadApiFile(`/reports/pdf/${selectedEventId}?organizationId=${activeOrgId}&type=${type}&lang=${lang}`, `${selectedEventId}_${type}_${lang}.pdf`);
      } else if (format === 'excel') {
        await downloadApiFile(`/reports/excel/${selectedEventId}?organizationId=${activeOrgId}`, `${selectedEventId}_report.xlsx`);
      } else {
        await downloadApiFile(`/reports/csv/${selectedEventId}?organizationId=${activeOrgId}`, `${selectedEventId}_contributions.csv`);
      }
      toast({ title: 'Report Downloaded', variant: 'success' });
    } catch (err) {
      toast({ title: 'Download failed', description: err.message, variant: 'error' });
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">Reports &amp; Exports Center</h1>
        <p className="text-sm text-ink-secondary mt-1">
          On-demand A4 Tamil, English &amp; Bilingual Moi PDFs, multi-sheet ExcelJS workbooks, and annual summaries.
        </p>
      </div>

      <Card className="space-y-6">
        <div className="grid sm:grid-cols-2 gap-4 items-end">
          <Select label="Select Event for On-Demand Report" value={selectedEventId} onChange={(e) => setSelectedEventId(e.target.value)}>
            {events.map((ev) => (
              <option key={ev.eventId} value={ev.eventId}>{ev.eventName} ({ev.eventId})</option>
            ))}
          </Select>
          <div className="flex flex-wrap gap-2.5">
            <Button variant="primary" size="sm" onClick={() => exportFile('pdf', 'traditional', 'ta')}>
              <FileDown className="w-4 h-4" /> Tamil Moi PDF
            </Button>
            <Button variant="gold" size="sm" onClick={() => exportFile('pdf', 'detailed', 'bilingual')}>
              <FileDown className="w-4 h-4" /> Bilingual A4 PDF
            </Button>
            <Button variant="success" size="sm" onClick={() => exportFile('excel')}>
              <FileSpreadsheet className="w-4 h-4" /> Excel (.xlsx)
            </Button>
            <Button variant="outline" size="sm" onClick={() => exportFile('csv')}>
              CSV
            </Button>
          </div>
        </div>
      </Card>

      <Card padded={false}>
        <div className="p-6 border-b border-ivory-border flex items-center justify-between">
          <h2 className="text-lg font-bold font-heading text-maroon-deep flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-maroon-primary" /> Monthly &amp; Annual Contribution Summary ({year})
          </h2>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="h-10 px-3 rounded-xl border border-ivory-border bg-white text-sm font-semibold">
            <option value={2026}>2026</option>
            <option value={2025}>2025</option>
            <option value={2024}>2024</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-ivory-warm border-b border-ivory-border text-xs font-bold uppercase text-ink-secondary">
                <th className="py-3.5 pl-6 pr-3">Month</th>
                <th className="py-3.5 px-3 text-right">Events</th>
                <th className="py-3.5 px-3 text-right">Cash</th>
                <th className="py-3.5 px-3 text-right">Verified UPI</th>
                <th className="py-3.5 px-3 text-right">Gifts</th>
                <th className="py-3.5 pl-3 pr-6 text-right">Sponsored Expenses</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ivory-border text-sm tabular-nums">
              {periodMonths.map((m) => (
                <tr key={m.monthIndex} className="h-14 hover:bg-ivory-warm/40">
                  <td className="pl-6 pr-3 font-semibold">{m.month} {year}</td>
                  <td className="px-3 text-right">{m.eventCount}</td>
                  <td className="px-3 text-right">{formatINR(m.cashPaise)}</td>
                  <td className="px-3 text-right font-bold text-maroon-primary">{formatINR(m.verifiedUpiPaise)}</td>
                  <td className="px-3 text-right">{m.giftItems} items</td>
                  <td className="pl-3 pr-6 text-right">{formatINR(m.expensesPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
