"use client";

import { useState } from "react";
import {
  ShieldCheck,
  KeyRound,
  Download,
  LogOut,
  Loader2,
  CheckCircle2,
  SunMoon,
} from "lucide-react";
import ThemeToggle from "./ThemeToggle";

interface SecurityTabProps {
  username: string;
  initialTotpEnabled: boolean;
}

export default function SecurityTab({ username, initialTotpEnabled }: SecurityTabProps) {
  const [totpEnabled, setTotpEnabled] = useState(initialTotpEnabled);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function startTotpSetup() {
    setMessage(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/2fa");
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Error al generar 2FA" });
      } else {
        setQrDataUrl(data.qrDataUrl);
        setSecret(data.secret);
      }
    } finally {
      setLoading(false);
    }
  }

  async function confirmTotp(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/2fa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: totpCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Código incorrecto" });
      } else {
        setTotpEnabled(true);
        setQrDataUrl(null);
        setSecret(null);
        setTotpCode("");
        setMessage({ type: "ok", text: "2FA activado correctamente." });
      }
    } finally {
      setLoading(false);
    }
  }

  async function disableTotp(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/2fa", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: disablePassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "No se pudo desactivar 2FA" });
      } else {
        setTotpEnabled(false);
        setDisablePassword("");
        setMessage({ type: "ok", text: "2FA desactivado." });
      }
    } finally {
      setLoading(false);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Error al cambiar contraseña" });
      } else {
        setCurrentPassword("");
        setNewPassword("");
        setMessage({
          type: "ok",
          text: "Contraseña actualizada y sesiones anteriores cerradas.",
        });
      }
    } finally {
      setLoading(false);
    }
  }

  async function revokeAllSessions() {
    if (!confirm("¿Cerrar sesión en todos tus dispositivos?")) return;
    await fetch("/api/auth/logout", { method: "DELETE" });
    window.location.reload();
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          Seguridad y Respaldo
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Usuario conectado:{" "}
          <span className="text-slate-800 dark:text-slate-200 font-medium">{username}</span>
        </p>
      </div>

      {message && (
        <div
          className={`p-3.5 rounded-2xl border text-sm ${
            message.type === "ok"
              ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
              : "bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Appearance Card */}
      <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <SunMoon className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white">
              Apariencia (Modo Día / Noche)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Automático sigue la configuración de tu iPhone o PC, o puedes fijarlo en Día o Noche.
            </p>
          </div>
        </div>
        <ThemeToggle variant="segmented" />
      </div>

      {/* 2FA Card */}
      <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white">
                Autenticación en 2 pasos (2FA)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Compatible con Contraseñas de iPhone, Google Authenticator o Authy
              </p>
            </div>
          </div>
          {totpEnabled && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" /> Activo
            </span>
          )}
        </div>

        {!totpEnabled && !qrDataUrl && (
          <button
            onClick={startTotpSetup}
            disabled={loading}
            className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition cursor-pointer"
          >
            Activar 2FA ahora
          </button>
        )}

        {qrDataUrl && (
          <form
            onSubmit={confirmTotp}
            className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800"
          >
            <p className="text-sm text-slate-700 dark:text-slate-300">
              1. Escanea este código QR con tu iPhone (Cámara o app de Contraseñas/Autenticador):
            </p>
            <div className="flex flex-col sm:flex-row items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt="QR 2FA"
                className="w-44 h-44 rounded-2xl bg-white p-2 border border-slate-200 dark:border-transparent"
              />
              <div className="text-xs text-slate-500 dark:text-slate-400 space-y-2">
                <p>O ingresa esta clave manualmente:</p>
                <code className="block p-2.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-emerald-700 dark:text-emerald-400 font-mono break-all">
                  {secret}
                </code>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                2. Ingresa el código de 6 dígitos para confirmar:
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="000000"
                  className="w-40 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono text-center tracking-widest"
                />
                <button
                  type="submit"
                  disabled={loading || totpCode.length !== 6}
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm cursor-pointer"
                >
                  Confirmar
                </button>
              </div>
            </div>
          </form>
        )}

        {totpEnabled && (
          <form
            onSubmit={disableTotp}
            className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200 dark:border-slate-800"
          >
            <input
              type="password"
              required
              value={disablePassword}
              onChange={(e) => setDisablePassword(e.target.value)}
              placeholder="Contraseña para desactivar 2FA"
              className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-sm font-medium transition cursor-pointer"
            >
              Desactivar 2FA
            </button>
          </form>
        )}
      </div>

      {/* Password Change */}
      <form
        onSubmit={changePassword}
        className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5 space-y-4"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white">
              Cambiar contraseña
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Mínimo 10 caracteres</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Contraseña actual"
            className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
          />
          <input
            type="password"
            required
            minLength={10}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Nueva contraseña"
            className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-sm font-semibold transition inline-flex items-center gap-2 cursor-pointer"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          Actualizar contraseña
        </button>
      </form>

      {/* Backup & Sessions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <a
          href="/api/backup"
          className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5 hover:border-slate-300 dark:hover:border-slate-700 transition flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <Download className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-semibold text-slate-900 dark:text-white text-sm">
              Descargar respaldo JSON
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Exporta todas tus cuentas y movimientos
            </p>
          </div>
        </a>

        <button
          onClick={revokeAllSessions}
          className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5 hover:border-rose-500/40 transition flex items-center gap-3 text-left cursor-pointer"
        >
          <div className="w-10 h-10 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <LogOut className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-semibold text-slate-900 dark:text-white text-sm">
              Cerrar todas las sesiones
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Desconecta iPhone, PC y otros navegadores
            </p>
          </div>
        </button>
      </div>
    </div>
  );
}
