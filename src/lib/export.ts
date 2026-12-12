import { formatKz, formatDate } from './format';

// Gera CSV a partir de linhas de dados
export function exportToCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (val: string | number) => {
    const s = String(val);
    if (s.includes(';') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvContent = [
    headers.map(escape).join(';'),
    ...rows.map((row) => row.map(escape).join(';')),
  ].join('\n');

  const bom = '\uFEFF';
  const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, filename + '.csv');
}

export function exportToPDF(title: string, company: string, periodLabel: string, headers: string[], rows: (string | number)[][], summary?: { label: string; value: string }[]): void {
  const win = window.open('', '_blank');
  if (!win) return;

  const tableRows = rows.map((row, i) => {
    const isTotal = row[0]?.toString().toLowerCase().includes('total');
    const bg = isTotal ? '#f1f5f9' : i % 2 === 0 ? '#ffffff' : '#f8fafc';
    const weight = isTotal ? 'font-weight: 600;' : '';
    return `<tr style="background:${bg};${weight}">${row.map((cell, ci) => `<td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;${ci > 0 ? 'text-align:right;' : ''}">${cell}</td>`).join('')}</tr>`;
  }).join('');

  const summaryHtml = summary
    ? `<div style="margin-top:20px;padding:16px;background:#f1f5f9;border-radius:8px;">
        ${summary.map((s) => `<div style="display:flex;justify-content:space-between;padding:4px 0;"><span style="color:#475569;">${s.label}</span><span style="font-weight:600;color:#0f172a;">${s.value}</span></div>`).join('')}
      </div>`
    : '';

  win.document.write(`<!DOCTYPE html>
<html lang="pt">
<head>
<meta charset="UTF-8">
<title>${title}</title>
<style>
  * { font-family: 'Segoe UI', Arial, sans-serif; }
  body { margin: 24px; color: #0f172a; }
  .header { border-bottom: 3px solid #1e40af; padding-bottom: 16px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-start; }
  .company-name { font-size: 22px; font-weight: 700; color: #1e3a8a; }
  .company-sub { font-size: 13px; color: #64748b; margin-top: 4px; }
  .report-title { font-size: 18px; font-weight: 600; color: #1e40af; margin-bottom: 4px; }
  .report-period { font-size: 13px; color: #64748b; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { background: #1e3a8a; color: white; padding: 8px 10px; text-align: left; font-weight: 600; }
  th:not(:first-child) { text-align: right; }
  .footer { margin-top: 30px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8; text-align: center; }
  @media print { body { margin: 12px; } }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="company-name">${company}</div>
      <div class="company-sub">FluxoCaixa Angola PRO</div>
    </div>
    <div style="text-align:right;">
      <div class="report-title">${title}</div>
      <div class="report-period">${periodLabel}</div>
    </div>
  </div>
  <table>
    <thead><tr>${headers.map((h, i) => `<th style="${i > 0 ? 'text-align:right;' : ''}">${h}</th>`).join('')}</tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
  ${summaryHtml}
  <div class="footer">Documento gerado por FluxoCaixa Angola PRO em ${formatDate(new Date())}</div>
  <script>window.onload = function() { window.print(); }</script>
</body>
</html>`);
  win.document.close();
}

export function shareViaWhatsApp(text: string): void {
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
