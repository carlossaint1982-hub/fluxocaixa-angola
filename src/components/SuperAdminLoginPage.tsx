import { useState, FormEvent, useRef, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/Button';
import { ShieldAlert, ArrowRight, KeyRound, Lock } from 'lucide-react';

export function SuperAdminLoginPage() {
  const { superAdminLogin, user, session } = useAuth();
  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (inputRefs.current[0]) {
      inputRefs.current[0]?.focus();
    }
  }, []);

  // If already logged in as super_admin, redirect handled by App.tsx
  if (session?.user && user?.perfil === 'super_admin') {
    return null; // App.tsx will render SuperAdminPage
  }

  // If logged in as a company user trying to access /admin, show access restricted
  if (session?.user && user && user.perfil !== 'super_admin') {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-6">
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 rounded-full bg-red-600/20 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-8 h-8 text-red-500" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Acesso Restrito</h2>
          <p className="text-slate-400 text-sm mb-6">
            Esta área é exclusiva para a administração da plataforma.
          </p>
          <Button variant="outline" onClick={() => { window.location.href = '/'; }} className="border-slate-600 text-slate-300 hover:bg-slate-800">
            Voltar ao Início
          </Button>
        </div>
      </div>
    );
  }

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
    const { error: err } = await superAdminLogin(fullCode);
    if (err) setError(err);
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-6 relative overflow-hidden">
      <div className="absolute top-0 left-0 w-96 h-96 bg-red-600/10 rounded-full blur-3xl -translate-y-1/3 -translate-x-1/3" />
      <div className="absolute bottom-0 right-0 w-80 h-80 bg-slate-700/20 rounded-full blur-3xl translate-y-1/3 translate-x-1/3" />

      <div className="relative z-10 w-full max-w-sm">
        <div className="text-center mb-10">
          <div className="w-14 h-14 bg-red-600 rounded-xl flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white">Painel de Gestão</h1>
          <p className="text-slate-400 text-sm mt-1.5">
            FluxoCaixa Angola PRO · Administração
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-300 mb-3 justify-center">
              <KeyRound className="w-4 h-4 text-slate-500" />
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
                  className="w-12 h-14 sm:w-14 sm:h-16 text-center text-2xl font-bold border-2 rounded-xl transition-all focus:outline-none focus:ring-2 focus:ring-red-500/40 focus:border-red-500 bg-slate-800 text-white border-slate-700"
                  placeholder="·"
                />
              ))}
            </div>
          </div>

          {error && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-sm text-red-400 text-center">
              {error}
            </div>
          )}

          <Button type="submit" size="lg" loading={loading} className="w-full" variant="danger">
            {loading ? 'A verificar...' : 'Entrar'} <ArrowRight className="w-4 h-4" />
          </Button>
        </form>

        <div className="mt-6 text-center text-xs text-slate-500">
          Acesso restrito à administração da plataforma.
        </div>
      </div>
    </div>
  );
}
