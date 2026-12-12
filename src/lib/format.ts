// Formatação de valores em Kwanza: 15.000,00 Kz
// Ponto para milhares, vírgula para cêntimos.

export function formatKz(value: number | null | undefined): string {
  if (value === null || value === undefined || isNaN(value)) return '0,00 Kz';
  const fixed = Math.abs(value).toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const withThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const formatted = `${withThousands},${decPart}`;
  return value < 0 ? `-${formatted} Kz` : `${formatted} Kz`;
}

export function formatKzShort(value: number | null | undefined): string {
  if (value === null || value === undefined || isNaN(value)) return '0,00 Kz';
  return formatKz(value).replace(' Kz', ' Kz');
}

export function formatNumberInput(raw: string): string {
  // Permite apenas dígitos e vírgula. Formata automaticamente com separadores.
  let digits = raw.replace(/[^\d,]/g, '');
  // Garante apenas uma vírgula
  const firstComma = digits.indexOf(',');
  if (firstComma !== -1) {
    digits = digits.slice(0, firstComma + 1) + digits.slice(firstComma + 1).replace(/,/g, '');
  }
  let [intPart, decPart] = digits.split(',');
  if (!intPart) intPart = '0';
  intPart = intPart.replace(/^0+(?=\d)/, '');
  if (intPart === '') intPart = '0';
  intPart = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (digits.includes(',')) {
    decPart = (decPart || '').slice(0, 2);
    return `${intPart},${decPart}`;
  }
  return intPart;
}

export function parseKzInput(formatted: string): number {
  // Converte "15.000,00" -> 15000.00
  const cleaned = formatted.replace(/\./g, '').replace(',', '.');
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

export function formatPercent(value: number): string {
  if (isNaN(value) || !isFinite(value)) return '0,00 %';
  const fixed = value.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const withThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${withThousands},${decPart} %`;
}

export function formatDate(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export function formatDateTime(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  return `${formatDate(d)} ${time}`;
}

export const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export const MESES_ABREV = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];
