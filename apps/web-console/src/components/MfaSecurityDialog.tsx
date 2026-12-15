import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import {
  CheckCircle,
  Copy,
  Key,
  LockKey,
  ShieldCheck,
  ShieldWarning,
  X,
} from '@phosphor-icons/react';
import type { AuthenticatedUser } from '@eden/contracts';

export interface MfaStatusSummary {
  mfaEnabled: boolean;
  enrolledAt: string | null;
  privilegedRole: boolean;
  enforcedByPolicy: boolean;
  recoveryCodesRemaining: number;
}

export interface PendingMfaChallenge {
  mfaChallengeToken: string;
  username: string;
  role: string;
  expiresInSeconds: number;
}

interface MfaSecurityDialogProps {
  isOpen: boolean;
  onClose: () => void;
  apiBase: string;
  token: string | null;
  user: AuthenticatedUser | null;
  mfaStatus: MfaStatusSummary | null;
  pendingChallenge: PendingMfaChallenge | null;
  onChallengeCompleted: (session: { accessToken: string; user: AuthenticatedUser }) => Promise<void>;
  onStatusChanged: () => Promise<void>;
}

export function MfaSecurityDialog({
  isOpen,
  onClose,
  apiBase,
  token,
  user,
  mfaStatus,
  pendingChallenge,
  onChallengeCompleted,
  onStatusChanged,
}: MfaSecurityDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const titleId = useId();
  const codeInputId = useId();
  const hintId = useId();
  const errorId = useId();

  const [enrollData, setEnrollData] = useState<{
    secretBase32: string;
    otpauthUri: string;
    accountName: string;
  } | null>(null);
  const [issuedRecoveryCodes, setIssuedRecoveryCodes] = useState<string[] | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [useRecoveryFormat, setUseRecoveryFormat] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleNativeClose = () => {
      dialog.returnValue = '';
      setLocalError(null);
      setOtpCode('');
      onClose();
    };

    dialog.addEventListener('close', handleNativeClose);
    return () => dialog.removeEventListener('close', handleNativeClose);
  }, [onClose]);

  const handleCopyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedNotice(`${label} copiado al portapapeles.`);
      setTimeout(() => setCopiedNotice(null), 2500);
    } catch {
      setCopiedNotice(null);
    }
  };

  const handleStartEnroll = async () => {
    if (!token) return;
    setSubmitting(true);
    setLocalError(null);
    setIssuedRecoveryCodes(null);
    try {
      const res = await fetch(`${apiBase}/api/v1/auth/mfa/enroll`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await res.json()) as {
        secretBase32?: string;
        otpauthUri?: string;
        accountName?: string;
        detail?: string;
      };
      if (!res.ok || !body.secretBase32 || !body.otpauthUri) {
        throw new Error(body.detail ?? 'No fue posible iniciar el enrolamiento MFA.');
      }
      setEnrollData({
        secretBase32: body.secretBase32,
        otpauthUri: body.otpauthUri,
        accountName: body.accountName ?? user?.username ?? '',
      });
      setOtpCode('');
      setTimeout(() => codeInputRef.current?.focus(), 40);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Error al generar secreto TOTP');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmEnroll = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (!token) return;
    setSubmitting(true);
    setLocalError(null);
    try {
      const res = await fetch(`${apiBase}/api/v1/auth/mfa/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: otpCode.trim() }),
      });
      const body = (await res.json()) as {
        mfaEnabled?: boolean;
        recoveryCodes?: string[];
        detail?: string;
      };
      if (!res.ok || !body.mfaEnabled) {
        codeInputRef.current?.focus();
        throw new Error(body.detail ?? 'Código TOTP inválido. Verifique los 6 dígitos actuales.');
      }
      setIssuedRecoveryCodes(body.recoveryCodes ?? []);
      setEnrollData(null);
      setOtpCode('');
      await onStatusChanged();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Error al confirmar MFA');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisableMfa = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (!token) return;
    setSubmitting(true);
    setLocalError(null);
    try {
      const res = await fetch(`${apiBase}/api/v1/auth/mfa/disable`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: otpCode.trim() }),
      });
      const body = (await res.json()) as { mfaEnabled?: boolean; detail?: string };
      if (!res.ok) {
        codeInputRef.current?.focus();
        throw new Error(body.detail ?? 'Código inválido para desactivar MFA.');
      }
      setOtpCode('');
      setIssuedRecoveryCodes(null);
      await onStatusChanged();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Error al desactivar MFA');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyChallenge = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (!pendingChallenge) return;
    setSubmitting(true);
    setLocalError(null);
    try {
      const res = await fetch(`${apiBase}/api/v1/auth/mfa/verify-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mfaChallengeToken: pendingChallenge.mfaChallengeToken,
          code: otpCode.trim(),
        }),
      });
      const body = (await res.json()) as {
        accessToken?: string;
        user?: AuthenticatedUser;
        detail?: string;
      };
      if (!res.ok || !body.accessToken || !body.user) {
        codeInputRef.current?.focus();
        throw new Error(body.detail ?? 'Código MFA incorrecto.');
      }
      setOtpCode('');
      await onChallengeCompleted({ accessToken: body.accessToken, user: body.user });
      dialogRef.current?.close();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Error al verificar segundo factor');
    } finally {
      setSubmitting(false);
    }
  };

  const isChallengeMode = pendingChallenge !== null;

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} className="eden-modal-dialog">
      <div
        className="flex items-center justify-between border-b px-4 py-3"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2">
          <ShieldCheck size={20} style={{ color: 'var(--accent-eden)' }} />
          <h1 id={titleId} className="m-0 text-sm font-bold">
            {isChallengeMode
              ? 'Verificación Multifactor Requerida (MFA TOTP)'
              : 'Seguridad Multifactor (MFA RFC 6238)'}
          </h1>
        </div>
        <button
          type="button"
          className="eden-btn-secondary px-2 py-1 text-xs"
          aria-label="Cerrar ventana de seguridad MFA"
          onClick={() => dialogRef.current?.close()}
        >
          <X size={15} />
        </button>
      </div>

      <div className="flex flex-col gap-3 p-4 text-xs">
        {localError && (
          <div
            id={errorId}
            role="alert"
            className="flex items-start gap-2 rounded-md p-2.5 font-medium"
            style={{
              backgroundColor: 'var(--status-critical-tint)',
              color: 'var(--status-critical-ink)',
              border: '1px solid var(--status-critical)',
            }}
          >
            <ShieldWarning size={16} className="mt-0.5 shrink-0" />
            <span>{localError}</span>
          </div>
        )}

        {copiedNotice && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-md p-2 font-medium"
            style={{
              backgroundColor: 'var(--accent-eden-tint)',
              color: 'var(--accent-eden-ink)',
            }}
          >
            <CheckCircle size={15} />
            <span>{copiedNotice}</span>
          </div>
        )}

        {isChallengeMode && pendingChallenge ? (
          <form action="/api/v1/auth/mfa/verify-login" method="POST" onSubmit={handleVerifyChallenge} className="flex flex-col gap-3">
            <div className="eden-card p-3">
              <div className="font-semibold">
                Cuenta protegida: <span className="font-mono-num">{pendingChallenge.username}</span> ({pendingChallenge.role})
              </div>
              <div className="mt-1" style={{ color: 'var(--ink-secondary)' }}>
                Esta cuenta administrativa o gubernamental exige segundo factor criptográfico antes de emitir credenciales Ed25519.
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor={codeInputId} className="font-semibold">
                  {useRecoveryFormat ? 'Código de recuperación de emergencia' : 'Código autenticador de 6 dígitos'}
                </label>
                <button
                  type="button"
                  className="cursor-pointer border-0 bg-transparent p-0 text-xs underline"
                  style={{ color: 'var(--accent-eden-ink)' }}
                  onClick={() => {
                    setUseRecoveryFormat((v) => !v);
                    setOtpCode('');
                    setLocalError(null);
                  }}
                >
                  {useRecoveryFormat ? 'Usar código TOTP de 6 dígitos' : 'Usar código de recuperación'}
                </button>
              </div>
              <p id={hintId} className="m-0" style={{ color: 'var(--ink-secondary)' }}>
                {useRecoveryFormat
                  ? 'Ingrese uno de sus códigos de respaldo con formato EDEN-XXXX-YYYY.'
                  : 'Abra su aplicación autenticadora e ingrese los 6 dígitos vigentes.'}
              </p>
              <input
                ref={codeInputRef}
                id={codeInputId}
                name="otp"
                type="text"
                inputMode={useRecoveryFormat ? 'text' : 'numeric'}
                autoComplete="one-time-code"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={useRecoveryFormat ? 16 : 6}
                pattern={useRecoveryFormat ? undefined : '\\d{6}'}
                aria-invalid={localError ? 'true' : undefined}
                aria-describedby={localError ? `${hintId} ${errorId}` : hintId}
                className="eden-otp-input"
                value={otpCode}
                onChange={(e) => {
                  setOtpCode(e.target.value);
                  if (localError) setLocalError(null);
                }}
                required
                autoFocus
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                className="eden-btn-secondary"
                onClick={() => dialogRef.current?.close()}
              >
                Cancelar
              </button>
              <button type="submit" className="eden-btn-primary" disabled={submitting}>
                {submitting ? 'Verificando...' : 'Verificar e iniciar sesión'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="eden-card flex items-center justify-between p-3">
              <div>
                <div className="font-semibold">
                  Sesión activa: {user?.fullName} (<span className="font-mono-num">{user?.username}</span>)
                </div>
                <div className="mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                  Estado actual:{' '}
                  <strong
                    style={{
                      color: mfaStatus?.mfaEnabled ? 'var(--accent-eden-ink)' : 'var(--status-warning-ink)',
                    }}
                  >
                    {mfaStatus?.mfaEnabled
                      ? `MFA TOTP Activo (${mfaStatus.recoveryCodesRemaining} códigos de respaldo disponibles)`
                      : 'Sin segundo factor configurado'}
                  </strong>
                </div>
              </div>
              <LockKey size={22} style={{ color: 'var(--accent-eden)' }} />
            </div>

            {issuedRecoveryCodes && issuedRecoveryCodes.length > 0 && (
              <div
                className="rounded-md p-3"
                style={{
                  backgroundColor: 'var(--accent-eden-tint)',
                  border: '1px solid var(--accent-eden)',
                }}
              >
                <div className="flex items-center justify-between font-bold" style={{ color: 'var(--accent-eden-ink)' }}>
                  <span>Guarde sus 8 códigos de recuperación de un solo uso</span>
                  <button
                    type="button"
                    className="eden-btn-secondary flex items-center gap-1 px-2 py-1 text-[11px]"
                    onClick={() => handleCopyText(issuedRecoveryCodes.join('\n'), 'Códigos de recuperación')}
                  >
                    <Copy size={13} />
                    Copiar
                  </button>
                </div>
                <p className="mt-1 mb-2 text-[11px]" style={{ color: 'var(--ink-primary)' }}>
                  Solo se muestran una vez. Cada código permite recuperar el acceso si cambia de teléfono.
                </p>
                <div className="grid grid-cols-2 gap-1.5 font-mono-num text-xs font-semibold">
                  {issuedRecoveryCodes.map((rc) => (
                    <div key={rc} className="eden-panel rounded px-2 py-1">
                      {rc}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!mfaStatus?.mfaEnabled && !enrollData && (
              <div className="flex flex-col gap-2.5">
                <p className="m-0 leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                  Proteja las atribuciones administrativas y regulatorias mediante códigos temporales RFC 6238 (compatibles con Google Authenticator, Microsoft Authenticator y Authy) con protección anti-replay y bitácora inmutable SHA-256.
                </p>
                <button
                  type="button"
                  className="eden-btn-primary flex items-center justify-center gap-1.5"
                  disabled={submitting}
                  onClick={handleStartEnroll}
                >
                  <Key size={16} />
                  {submitting ? 'Generando llave criptográfica...' : 'Generar llave MFA TOTP para esta cuenta'}
                </button>
              </div>
            )}

            {!mfaStatus?.mfaEnabled && enrollData && (
              <form action="/api/v1/auth/mfa/confirm" method="POST" onSubmit={handleConfirmEnroll} className="flex flex-col gap-3">
                <div className="eden-card flex flex-col gap-2 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">1. Registre esta llave Base32 en su autenticador:</span>
                    <button
                      type="button"
                      className="eden-btn-secondary flex items-center gap-1 px-2 py-1 text-[11px]"
                      onClick={() => handleCopyText(enrollData.secretBase32, 'Secreto Base32')}
                    >
                      <Copy size={13} />
                      Copiar llave
                    </button>
                  </div>
                  <code className="eden-panel block rounded p-2 font-mono-num text-xs font-bold break-all">
                    {enrollData.secretBase32}
                  </code>
                  <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                    <span>URI estándar RFC 6238 (SHA-1 · 6 dígitos · 30s)</span>
                    <button
                      type="button"
                      className="cursor-pointer border-0 bg-transparent p-0 text-[11px] underline"
                      style={{ color: 'var(--accent-eden-ink)' }}
                      onClick={() => handleCopyText(enrollData.otpauthUri, 'URI otpauth')}
                    >
                      Copiar URI otpauth://
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor={codeInputId} className="font-semibold">
                    2. Confirme con el código actual de 6 dígitos
                  </label>
                  <p id={hintId} className="m-0" style={{ color: 'var(--ink-secondary)' }}>
                    Ingrese los 6 dígitos que muestra su aplicación autenticadora para activar MFA.
                  </p>
                  <input
                    ref={codeInputRef}
                    id={codeInputId}
                    name="otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    pattern="\d{6}"
                    maxLength={6}
                    aria-invalid={localError ? 'true' : undefined}
                    aria-describedby={localError ? `${hintId} ${errorId}` : hintId}
                    className="eden-otp-input"
                    value={otpCode}
                    onChange={(e) => {
                      setOtpCode(e.target.value);
                      if (localError) setLocalError(null);
                    }}
                    required
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    className="eden-btn-secondary"
                    onClick={() => {
                      setEnrollData(null);
                      setOtpCode('');
                      setLocalError(null);
                    }}
                  >
                    Cancelar
                  </button>
                  <button type="submit" className="eden-btn-primary" disabled={submitting}>
                    {submitting ? 'Activando...' : 'Confirmar y activar MFA'}
                  </button>
                </div>
              </form>
            )}

            {mfaStatus?.mfaEnabled && (
              <form action="/api/v1/auth/mfa/disable" method="POST" onSubmit={handleDisableMfa} className="flex flex-col gap-2.5 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
                <label htmlFor={codeInputId} className="font-semibold">
                  Desactivar MFA (requiere validación criptográfica)
                </label>
                <p id={hintId} className="m-0" style={{ color: 'var(--ink-secondary)' }}>
                  Ingrese un código TOTP vigente de 6 dígitos o un código de recuperación para revocar el factor actual.
                </p>
                <input
                  ref={codeInputRef}
                  id={codeInputId}
                  name="otp"
                  type="text"
                  inputMode="text"
                  autoComplete="one-time-code"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={16}
                  aria-invalid={localError ? 'true' : undefined}
                  aria-describedby={localError ? `${hintId} ${errorId}` : hintId}
                  className="eden-otp-input"
                  value={otpCode}
                  onChange={(e) => {
                    setOtpCode(e.target.value);
                    if (localError) setLocalError(null);
                  }}
                  required
                />
                <div className="flex justify-end">
                  <button type="submit" className="eden-btn-danger" disabled={submitting}>
                    {submitting ? 'Revocando...' : 'Desactivar MFA en esta cuenta'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
