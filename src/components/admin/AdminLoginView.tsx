import React, { useState } from 'react';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MessageCircle,
  Sparkles,
} from 'lucide-react';
import { auth, db } from '../../firebase';
import { buildWhatsAppUrl } from '../../utils/formatters';

interface AdminLoginViewProps {
  businessName: string;
  whatsappNumber: string;
  onBackToWelcome: () => void;
  onBackToPublic: () => void;
  authError?: string;
  onClearAuthError?: () => void;
}

function mapFirebaseAuthError(code: string | undefined): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo o contraseña incorrectos.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos. Espera unos minutos.';
    case 'auth/unauthorized-domain':
      return 'Este dominio no está autorizado en Firebase.';
    case 'auth/operation-not-allowed':
      return 'El método Correo/Contraseña aún no está habilitado en Firebase Authentication.';
    case 'permission-denied':
      return 'Tu cuenta no tiene permisos de administración.';
    default:
      return 'No pudimos iniciar sesión. Intenta de nuevo.';
  }
}

export function AdminLoginView({
  businessName,
  whatsappNumber,
  onBackToWelcome,
  onBackToPublic,
  authError,
  onClearAuthError,
}: AdminLoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    onClearAuthError?.();

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('Correo o contraseña incorrectos.');
      return;
    }

    setSubmitting(true);
    try {
      const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
      const adminSnap = await getDoc(doc(db, 'admins', credential.user.uid));
      if (!adminSnap.exists()) {
        setError('Tu cuenta no tiene permisos de administración.');
        await signOut(auth);
        return;
      }
      setPassword('');
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : undefined;
      setError(mapFirebaseAuthError(code));
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = error || authError;

  return (
    <div className="min-h-screen bg-[#FAF8F6] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-[#E8E2DC] rounded-2xl p-8 space-y-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-medium text-[#9D5C63]">
            <Sparkles className="w-4 h-4" />
            <span>Beauty Agenda · Andrea Rojas</span>
          </div>
          <h1 className="font-editorial text-3xl font-semibold text-[#1F1B1A]">
            Acceso privado de Andrea Rojas
          </h1>
          <p className="text-sm text-[#6E6560] leading-relaxed">
            Inicia sesión con tu correo electrónico y contraseña autorizados para administrar{' '}
            {businessName}.
          </p>
        </div>

        {displayError && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 leading-relaxed">
            {displayError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#6E6560] mb-1.5">
              Correo electrónico *
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#6E6560] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="correo@ejemplo.com"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#6E6560] mb-1.5">
              Contraseña *
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#6E6560] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-10 py-2.5 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6E6560] hover:text-[#1F1B1A]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 bg-[#1F1B1A] text-white text-sm font-medium rounded-lg hover:bg-[#9D5C63] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Lock className="w-4 h-4" />
            <span>{submitting ? 'Verificando acceso...' : 'Iniciar sesión'}</span>
          </button>
        </form>

        <div className="pt-4 border-t border-[#E8E2DC] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToWelcome}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6E6560] hover:text-[#1F1B1A]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver al inicio
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToPublic}
              className="text-xs font-medium text-[#6E6560] hover:text-[#1F1B1A]"
            >
              Reservas clientas
            </button>
            <a
              href={buildWhatsAppUrl(whatsappNumber || '573215278069')}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#9D5C63] hover:underline"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
