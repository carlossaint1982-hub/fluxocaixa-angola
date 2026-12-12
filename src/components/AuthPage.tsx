import { useState, FormEvent, useRef, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/Button';
import { Wallet, ArrowRight, KeyRound, Building2 } from 'lucide-react';

export function AuthPage() {
  const { loginWithCode } = useAuth();
  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [companyName, setCompanyName] = useState<string | null>(null);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const empresaSlug = params.get('empresa');
    if (empresaSlug) {
      supabase
        .from('companies')
        .select('nome')
        .eq('slug', empresaSlug)
        .maybeSingle()
        .then(({ data }) => {
          if (data?.nome) setCompanyName(data.nome);
        });
    }
    if (inputRefs.current[0]) {
      inputRefs.current[0]?.focus();
    }
  }, []);

  const handleCodeChange = (index: number, value: string) => {
    if (!/^\d?$/.test(value)) return;
    const newCode = [...code];
    newCode[index] = value;
    setCode(newCode);
    if (value && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleCodeKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !code[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleCodePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length > 0) {
      const newCode = ['', '', '', '', '', ''];
      for (let i = 0; i < pasted.length; i++) newCode[i] = pasted[i];
      setCode(newCode);
      if (pasted.length < 6) inputRefs.current[pasted.length]?.focus();
      else inputRefs.current[5]?.focus();
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const fullCode = code.join('');
    if (fullCode.length !== 6) {
      setError('Introduza os 6 dígitos do código de acesso.');
      return;
    }
    setLoading(true);
    const { error: err } = await loginWithCode(fullCode);
    if (err) setError(err);
    setLoading(false);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Lado esquerdo - branding */}
      <div className="lg:w-1/2 bg-gradient-to-br from-blue-900 via-blue-800 to-slate-900 text-white p-8 lg:p-12 flex flex-col justify-between min-h-[280px] lg:min-h-screen relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-blue-600/20 rounded-full blur-3xl -translate-y-1/3 translate-x-1/3" />
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl translate-y-1/3 -translate-x-1/4" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 bg-white/10 backdrop-blur rounded-xl flex items-center justify-center border border-white/20">
            <Wallet className="w-6 h-6 text-blue-200" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">FluxoCaixa</h1>
            <p className="text-blue-300 text-sm">Angola PRO</p>
          </div>
        </div>

        <div className="relative z-10 my-8 lg:my-0">
          <h2 className="text-3xl lg:text-4xl font-bold leading-tight mb-4">
            Sistema Integrado de Gestão e Demonstração de Fluxos de Caixa
          </h2>
          <p className="text-blue-200 text-base lg:text-lg leading-relaxed max-w-md">
            Conforme o Plano Geral de Contabilidade de Angola (Decreto n.º 82/2001) e o método direto da IAS 7.
          </p>
          <div className="mt-8 space-y-3">
            {['Acesso rápido com código de 6 dígitos', 'Plano de Contas PGC Angola pré-configurado', 'Demonstração de Fluxos de Caixa pelo método direto', 'Dados totalmente isolados por empresa'].map((f) => (
              <div key={f} className="flex items-center gap-2.5 text-blue-100">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span className="text-sm">{f}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 text-blue-300 text-xs">
          Moeda: Kwanza (Kz) · Português de Angola · Multi-empresa
        </div>
      </div>

      {/* Lado direito - formulário */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 lg:p-12 bg-slate-50">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <h2 className="text-2xl font-bold text-slate-900">Bem-vindo de volta</h2>
            <p className="text-slate-500 mt-1.5 text-sm">
              {companyName ? (
                <span className="flex items-center gap-1.5 justify-center">
                  <Building2 className="w-4 h-4 text-blue-500" />
                  <span>A aceder a <strong className="text-slate-700">{companyName}</strong></span>
                </span>
              ) : (
                'Introduza o seu código de acesso de 6 dígitos para entrar na sua empresa.'
              )}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-3 justify-center">
                <KeyRound className="w-4 h-4 text-slate-400" />
                Código de Acesso
              </label>
              <div className="flex justify-center gap-2 sm:gap-3" onPaste={handleCodePaste}>
                {code.map((digit, i) => (
                  <input
                    key={i}
                    ref={(el) => { inputRefs.current[i] = el; }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    onChange={(e) => handleCodeChange(i, e.target.value)}
                    onKeyDown={(e) => handleCodeKeyDown(i, e)}
                    className="w-12 h-14 sm:w-14 sm:h-16 text-center text-2xl font-bold border-2 rounded-xl transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 bg-white text-slate-900"
                    placeholder="·"
                  />
                ))}
              </div>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 text-center">
                {error}
              </div>
            )}

            <Button type="submit" size="lg" loading={loading} className="w-full">
              {loading ? 'A verificar...' : 'Entrar'} <ArrowRight className="w-4 h-4" />
            </Button>
          </form>

          <div className="mt-6 text-center text-xs text-slate-400">
            Não tem código? Contacte o responsável da sua empresa.
          </div>

          <div className="mt-8 text-center text-xs text-slate-300">
            © 2026 FluxoCaixa Angola PRO — Gestão Financeira para Empresas em Angola
          </div>
        </div>
      </div>
    </div>
  );
}
