import React, { useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  signOut,
  updatePassword,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { auth } from '../../firebase';

interface AdminSecurityViewProps {
  onRefreshAuth: () => Promise<void>;
}

function mapSecurityError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : undefined;

  switch (code) {
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'La contraseña actual ingresada no es correcta.';
    case 'auth/invalid-email':
      return 'El nuevo correo electrónico no tiene un formato válido.';
    case 'auth/email-already-in-use':
      return 'Ese correo electrónico ya está asociado a otra cuenta.';
    case 'auth/weak-password':
      return 'La nueva contraseña debe tener al menos 6 caracteres.';
    case 'auth/requires-recent-login':
      return 'Por seguridad, vuelve a iniciar sesión e intenta el cambio nuevamente.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos seguidos. Espera unos minutos e inténtalo de nuevo.';
    default:
      return err instanceof Error
        ? err.message
        : 'No pudimos completar la actualización de seguridad.';
  }
}

export function AdminSecurityView({ onRefreshAuth }: AdminSecurityViewProps) {
  const user = auth.currentUser;

  // Email change state
  const [newEmail, setNewEmail] = useState('');
  const [emailCurrentPassword, setEmailCurrentPassword] = useState('');
  const [showEmailPass, setShowEmailPass] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [refreshing, setRefreshing] = useState(false);

  const handleUpdateEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailFeedback(null);

    if (!user || !user.email) {
      setEmailFeedback({ type: 'err', text: 'No hay una sesión activa válida.' });
      return;
    }

    const trimmedEmail = newEmail.trim();
    if (!trimmedEmail || trimmedEmail.toLowerCase() === user.email.toLowerCase()) {
      setEmailFeedback({
        type: 'err',
        text: 'Ingresa un correo electrónico nuevo diferente al actual.',
      });
      return;
    }

    if (!emailCurrentPassword) {
      setEmailFeedback({
        type: 'err',
        text: 'Ingresa tu contraseña actual para autorizar el cambio de correo.',
      });
      return;
    }

    setSavingEmail(true);
    try {
      const credential = EmailAuthProvider.credential(user.email, emailCurrentPassword);
      await reauthenticateWithCredential(user, credential);
      await verifyBeforeUpdateEmail(user, trimmedEmail);
      setNewEmail('');
      setEmailCurrentPassword('');
      setEmailFeedback({
        type: 'ok',
        text: `Enviamos un enlace de confirmación a ${trimmedEmail}. Al confirmarlo en tu bandeja de entrada, tu acceso se actualizará conservando toda tu agenda, clientas e historial.`,
      });
    } catch (err) {
      setEmailFeedback({ type: 'err', text: mapSecurityError(err) });
    } finally {
      setSavingEmail(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);

    if (!user || !user.email) {
      setPasswordFeedback({ type: 'err', text: 'No hay una sesión activa válida.' });
      return;
    }

    if (newPassword.length < 6) {
      setPasswordFeedback({
        type: 'err',
        text: 'La nueva contraseña debe tener al menos 6 caracteres.',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        type: 'err',
        text: 'La nueva contraseña y su confirmación no coinciden.',
      });
      return;
    }

    setSavingPassword(true);
    try {
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback({
        type: 'ok',
        text: 'Tu contraseña se actualizó correctamente. Tus datos y citas permanecen intactos.',
      });
    } catch (err) {
      setPasswordFeedback({ type: 'err', text: mapSecurityError(err) });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSendVerification = async () => {
    if (!user) return;
    setEmailFeedback(null);
    setRefreshing(true);
    try {
      await sendEmailVerification(user);
      setEmailFeedback({
        type: 'ok',
        text: `Correo de verificación enviado a ${user.email}.`,
      });
    } catch (err) {
      setEmailFeedback({ type: 'err', text: mapSecurityError(err) });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Associated account summary */}
      <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium text-[#9D5C63]">
              <ShieldCheck className="w-4 h-4" />
              <span>Cuenta exclusiva de Andrea Rojas</span>
            </div>
            <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
              Seguridad y acceso
            </h3>
            <p className="text-xs text-[#6E6560]">
              Administra tu correo electrónico y contraseña de ingreso. Los cambios conservan tu mismo perfil, citas, clientas y servicios sin crear duplicados.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-rose-200 text-rose-700 rounded-lg hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar sesión
          </button>
        </div>

        <div className="bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs text-[#6E6560] block">Correo asociado actualmente</span>
            <span className="text-sm font-semibold font-mono text-[#1F1B1A]">
              {user?.email || 'No disponible'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {user?.emailVerified ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-md">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Correo verificado
              </span>
            ) : (
              <button
                type="button"
                disabled={refreshing}
                onClick={handleSendVerification}
                className="px-3 py-1.5 text-xs font-medium bg-amber-50 text-amber-900 border border-amber-200 rounded-lg"
              >
                Verificar correo
              </button>
            )}
            <button
              type="button"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await onRefreshAuth();
                } finally {
                  setRefreshing(false);
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#E8E2DC] rounded-lg bg-white hover:border-[#9D5C63]"
              title="Actualizar estado de sesión"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        </div>
      </div>

      {/* Change Email */}
      <form
        onSubmit={handleUpdateEmail}
        className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4"
      >
        <div>
          <h4 className="text-base font-semibold text-[#1F1B1A] flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#9D5C63]" />
            Cambiar correo electrónico de acceso
          </h4>
          <p className="text-xs text-[#6E6560] mt-0.5">
            Enviaremos un enlace de confirmación al nuevo correo para completar el cambio de forma segura.
          </p>
        </div>

        {emailFeedback && (
          <div
            className={`p-3 rounded-lg border text-xs leading-relaxed ${
              emailFeedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {emailFeedback.text}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#6E6560] mb-1">
              Nuevo correo electrónico *
            </label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="nuevo-correo@ejemplo.com"
              className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#6E6560] mb-1">
              Contraseña actual (para confirmar) *
            </label>
            <div className="relative">
              <input
                type={showEmailPass ? 'text' : 'password'}
                required
                value={emailCurrentPassword}
                onChange={(e) => setEmailCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-3 pr-9 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
              />
              <button
                type="button"
                onClick={() => setShowEmailPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6E6560]"
                aria-label="Mostrar u ocultar contraseña"
              >
                {showEmailPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingEmail}
            className="px-4 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {savingEmail ? 'Procesando cambio...' : 'Solicitar cambio de correo'}
          </button>
        </div>
      </form>

      {/* Change Password */}
      <form
        onSubmit={handleUpdatePassword}
        className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h4 className="text-base font-semibold text-[#1F1B1A] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#9D5C63]" />
              Cambiar contraseña
            </h4>
            <p className="text-xs text-[#6E6560] mt-0.5">
              Elige una contraseña segura de al menos 6 caracteres.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPasswords((v) => !v)}
            className="inline-flex items-center gap-1 text-xs text-[#6E6560] hover:text-[#1F1B1A]"
          >
            {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showPasswords ? 'Ocultar' : 'Mostrar'}
          </button>
        </div>

        {passwordFeedback && (
          <div
            className={`p-3 rounded-lg border text-xs leading-relaxed ${
              passwordFeedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {passwordFeedback.text}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-[#6E6560] mb-1">Contraseña actual *</label>
            <input
              type={showPasswords ? 'text' : 'password'}
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#6E6560] mb-1">Nueva contraseña *</label>
            <input
              type={showPasswords ? 'text' : 'password'}
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#6E6560] mb-1">Confirmar contraseña *</label>
            <input
              type={showPasswords ? 'text' : 'password'}
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repite la contraseña"
              className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingPassword}
            className="px-4 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {savingPassword ? 'Actualizando contraseña...' : 'Actualizar contraseña'}
          </button>
        </div>
      </form>
    </div>
  );
}
