import { ReactNode } from 'react';
import { FileText, Table, Share2 } from 'lucide-react';
import { Button } from './Button';

interface ExportButtonsProps {
  title: string;
  company: string;
  periodLabel: string;
  headers: string[];
  rows: (string | number)[][];
  summary?: { label: string; value: string }[];
  whatsappText?: string;
}

export function ExportButtons({ title, company, periodLabel, headers, rows, summary, whatsappText }: ExportButtonsProps) {
  const handlePDF = () => {
    import('@/lib/export').then((m) => m.exportToPDF(title, company, periodLabel, headers, rows, summary));
  };

  const handleCSV = () => {
    import('@/lib/export').then((m) => m.exportToCSV(title.replace(/\s+/g, '_'), headers, rows));
  };

  const handleWhatsApp = () => {
    const text = whatsappText || `${title} - ${company}\nPeríodo: ${periodLabel}\n\n${summary ? summary.map((s) => `${s.label}: ${s.value}`).join('\n') : ''}`;
    import('@/lib/export').then((m) => m.shareViaWhatsApp(text));
  };

  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" onClick={handlePDF}>
        <FileText className="w-4 h-4" /> PDF
      </Button>
      <Button variant="outline" size="sm" onClick={handleCSV}>
        <Table className="w-4 h-4" /> Excel
      </Button>
      <Button variant="success" size="sm" onClick={handleWhatsApp}>
        <Share2 className="w-4 h-4" /> WhatsApp
      </Button>
    </div>
  );
}
