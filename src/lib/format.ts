import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { MonitoringCheck, ReportRecord } from '../types.ts';

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'Unknown';
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function statusColorClass(status: string): string {
  switch (status) {
    case 'ONLINE':
    case 'VALID':
    case 'STRONG':
    case 'VERIFIED':
    case 'COMPLETED':
    case 'RESOLVED':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'DEGRADED':
    case 'EXPIRING':
    case 'WEAK':
    case 'WARNING':
    case 'PENDING':
    case 'PARTIAL_FAILURE':
    case 'ACKNOWLEDGED':
      return 'text-amber-600 dark:text-amber-400';
    case 'OFFLINE':
    case 'EXPIRED':
    case 'INVALID':
    case 'CRITICAL':
    case 'FAILED':
    case 'REVOKED':
    case 'ACTIVE':
      return 'text-rose-600 dark:text-rose-400';
    default:
      return 'text-slate-500 dark:text-slate-400';
  }
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadHistoryCsv(websiteName: string, checks: MonitoringCheck[]): void {
  const header = ['Checked At', 'Status', 'HTTP Status', 'Response Time (ms)', 'Error Type', 'Error Message'];
  const rows = checks.map((c) => [
    c.checkedAt,
    c.status,
    c.httpStatus ?? '',
    c.responseTimeMs ?? '',
    c.errorType ?? '',
    c.errorMessage ?? '',
  ]);
  const csv = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = websiteName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'website';
  a.href = url;
  a.download = `sentinelx-history-${slug}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadReportCsv(report: ReportRecord): void {
  const header = [
    'Website',
    'URL',
    'Checks',
    'Failed',
    'Uptime (%)',
    'Avg Response (ms)',
    'SSL Status',
    'SSL Days Left',
    'Header Score',
    'Missing Headers',
    'Alerts',
  ];
  const rows = report.summary.sites.map((s) => [
    s.name,
    s.url,
    s.totalChecks,
    s.failedChecks,
    s.uptimePercentage ?? 'Insufficient data',
    s.averageResponseMs ?? 'N/A',
    s.sslStatus,
    s.sslDaysRemaining ?? 'N/A',
    s.headerScore ?? 'N/A',
    s.missingHeaders ?? 'N/A',
    s.alertCount,
  ]);
  const csv = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sentinelx-report-${report.reportType.toLowerCase()}-${report.periodLabel.toLowerCase()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadReportPdf(report: ReportRecord): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('SentinelX Monitoring Report', 40, 48);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Type: ${report.reportType}  |  Period: ${report.periodLabel}  |  Generated: ${formatDateTime(report.summary.generatedAt)}  |  Total Checks: ${report.summary.totalChecks}`,
    40,
    68
  );

  autoTable(doc, {
    startY: 88,
    head: [[
      'Website',
      'URL',
      'Checks',
      'Failed',
      'Uptime',
      'Avg ms',
      'SSL',
      'Days Left',
      'Header Score',
      'Alerts',
    ]],
    body: report.summary.sites.map((s) => [
      s.name,
      s.url,
      String(s.totalChecks),
      String(s.failedChecks),
      s.uptimePercentage !== null ? `${s.uptimePercentage}%` : 'Insufficient',
      s.averageResponseMs !== null ? `${s.averageResponseMs} ms` : '—',
      s.sslStatus,
      s.sslDaysRemaining !== null ? String(s.sslDaysRemaining) : '—',
      s.headerScore !== null ? `${s.headerScore}/100` : '—',
      String(s.alertCount),
    ]),
    styles: { fontSize: 8.5, cellPadding: 6 },
    headStyles: { fillColor: [79, 70, 229], textColor: 255 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 180;
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(report.summary.disclaimer, 40, finalY + 24, { maxWidth: 740 });

  doc.save(`sentinelx-report-${report.reportType.toLowerCase()}-${report.periodLabel.toLowerCase()}.pdf`);
}
