import { Select } from './ui/Input';

export interface PeriodoSelecionado {
  tipo: 'mes' | 'trimestre' | 'ano' | 'intervalo';
  ano: number;
  mes?: number;
  trimestre?: number;
  dataInicio?: string;
  dataFim?: string;
}

interface PeriodoSelectorProps {
  value: PeriodoSelecionado;
  onChange: (p: PeriodoSelecionado) => void;
}

const ANOS = (() => {
  const atual = new Date().getFullYear();
  const anos: number[] = [];
  for (let a = atual - 5; a <= atual + 1; a++) anos.push(a);
  return anos;
})();

export function PeriodoSelector({ value, onChange }: PeriodoSelectorProps) {
  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="w-44">
        <Select
          label="Período"
          value={value.tipo}
          onChange={(e) => {
            const tipo = e.target.value as PeriodoSelecionado['tipo'];
            if (tipo === 'mes') onChange({ tipo, ano: value.ano, mes: value.mes ?? new Date().getMonth() + 1 });
            else if (tipo === 'trimestre') onChange({ tipo, ano: value.ano, trimestre: 1 });
            else if (tipo === 'ano') onChange({ tipo, ano: value.ano });
            else onChange({ tipo, ano: value.ano, dataInicio: `${value.ano}-01-01`, dataFim: `${value.ano}-12-31` });
          }}
        >
          <option value="mes">Mensal</option>
          <option value="trimestre">Trimestral</option>
          <option value="ano">Anual</option>
          <option value="intervalo">Intervalo Personalizado</option>
        </Select>
      </div>

      <div className="w-28">
        <Select label="Ano" value={value.ano} onChange={(e) => onChange({ ...value, ano: Number(e.target.value) })}>
          {ANOS.map((a) => <option key={a} value={a}>{a}</option>)}
        </Select>
      </div>

      {value.tipo === 'mes' && (
        <div className="w-40">
          <Select label="Mês" value={value.mes ?? 1} onChange={(e) => onChange({ ...value, mes: Number(e.target.value) })}>
            {meses.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
          </Select>
        </div>
      )}

      {value.tipo === 'trimestre' && (
        <div className="w-36">
          <Select label="Trimestre" value={value.trimestre ?? 1} onChange={(e) => onChange({ ...value, trimestre: Number(e.target.value) })}>
            <option value={1}>1.º Trimestre</option>
            <option value={2}>2.º Trimestre</option>
            <option value={3}>3.º Trimestre</option>
            <option value={4}>4.º Trimestre</option>
          </Select>
        </div>
      )}

      {value.tipo === 'intervalo' && (
        <>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Data Início</label>
            <input
              type="date"
              value={value.dataInicio ?? ''}
              onChange={(e) => onChange({ ...value, dataInicio: e.target.value })}
              className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 bg-white"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Data Fim</label>
            <input
              type="date"
              value={value.dataFim ?? ''}
              onChange={(e) => onChange({ ...value, dataFim: e.target.value })}
              className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 bg-white"
            />
          </div>
        </>
      )}
    </div>
  );
}

export function getPeriodoRange(p: PeriodoSelecionado): { inicio: string; fim: string } {
  const ano = p.ano;
  if (p.tipo === 'mes') {
    const mes = p.mes ?? 1;
    const inicio = `${ano}-${String(mes).padStart(2, '0')}-01`;
    const fimDate = new Date(ano, mes, 0);
    const fim = `${ano}-${String(mes).padStart(2, '0')}-${String(fimDate.getDate()).padStart(2, '0')}`;
    return { inicio, fim };
  }
  if (p.tipo === 'trimestre') {
    const t = p.trimestre ?? 1;
    const mesInicio = (t - 1) * 3 + 1;
    const mesFim = t * 3;
    const inicio = `${ano}-${String(mesInicio).padStart(2, '0')}-01`;
    const fimDate = new Date(ano, mesFim, 0);
    const fim = `${ano}-${String(mesFim).padStart(2, '0')}-${String(fimDate.getDate()).padStart(2, '0')}`;
    return { inicio, fim };
  }
  if (p.tipo === 'intervalo') {
    return { inicio: p.dataInicio ?? `${ano}-01-01`, fim: p.dataFim ?? `${ano}-12-31` };
  }
  return { inicio: `${ano}-01-01`, fim: `${ano}-12-31` };
}

export function getPeriodoLabel(p: PeriodoSelecionado): string {
  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  if (p.tipo === 'mes') return `${meses[(p.mes ?? 1) - 1]} ${p.ano}`;
  if (p.tipo === 'trimestre') return `${p.trimestre}.º Trimestre ${p.ano}`;
  if (p.tipo === 'intervalo') return `${p.dataInicio} a ${p.dataFim}`;
  return `Ano ${p.ano}`;
}
