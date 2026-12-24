import React, { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useUniverse } from '../context/UniverseContext';
import { ColorfulLogo } from '../components/ColorfulLogo';

interface CreatorLoginPageProps {
  onNavigate: (path: string) => void;
}

export const CreatorLoginPage: React.FC<CreatorLoginPageProps> = ({
  onNavigate,
}) => {
  const {
    authReady,
    isCreator,
    isCloudAdmin,
    signInWithPassword,
    signInWithGoogle,
    signOutUser,
  } = useUniverse();

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await signInWithPassword(password);
      if (res.success) {
        setPassword('');
        setSuccessMsg('Access granted. Opening Creator Studio...');
        setTimeout(() => {
          onNavigate('/creator/dashboard');
        }, 400);
      } else {
        setAuthError(res.error || 'Incorrect password. Access denied.');
      }
    } catch {
      setAuthError('Unable to verify password. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setSuccessMsg(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      setSuccessMsg('Cloud publishing verified. Opening Creator Studio...');
      setTimeout(() => {
        onNavigate('/creator/dashboard');
      }, 400);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Google sign-in failed. Please try again.',
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-md border border-[#F4F1EA]/15 bg-[#141417]/95 shadow-2xl p-8 sm:p-10 space-y-6 relative overflow-hidden backdrop-blur-md">
        {/* Ambient chromatic accents */}
        <div className="absolute -top-24 -right-24 w-60 h-60 bg-gradient-to-br from-[#B91C1C]/20 via-[#8B5CF6]/15 to-transparent rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-60 h-60 bg-gradient-to-tr from-[#06B6D4]/15 via-[#F59E0B]/10 to-transparent rounded-full blur-3xl pointer-events-none" />

        {/* Header */}
        <div className="flex flex-col items-center text-center space-y-3 relative z-10">
          <div className="p-2 rounded-2xl bg-gradient-to-br from-[#1C1917] to-[#0C0A09] border border-[#F4F1EA]/15 shadow-inner">
            <ColorfulLogo size="md" glow animated />
          </div>
          <p className="text-[11px] font-mono tracking-widest uppercase text-[#B91C1C] flex items-center gap-1.5 justify-center">
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Restricted Access</span>
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#F4F1EA] tracking-wide">
            Creator Studio
          </h1>
          <p className="text-xs sm:text-sm text-[#A8A29E] leading-relaxed max-w-xs">
            Sign in with Google for cross-device Cloud publishing, or enter the studio passcode.
          </p>
        </div>

        {!authReady ? (
          <div className="h-16 bg-[#0E0E10] border border-[#F4F1EA]/10 animate-pulse" />
        ) : isCreator ? (
          <div className="space-y-5 pt-2 relative z-10">
            <div className="border border-[#10B981]/30 bg-[#0E0E10] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-mono text-[#34D399]">
                <ShieldCheck className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                <span>
                  {isCloudAdmin
                    ? 'Cloud Creator Access Active'
                    : 'Local Studio Access Active (Connect Google for Cloud Sync)'}
                </span>
              </div>
              {!isCloudAdmin && (
                <button
                  type="button"
                  disabled={googleLoading}
                  onClick={() => void handleGoogleLogin()}
                  className="w-full py-2.5 px-4 border border-[#F4F1EA]/25 hover:border-[#B91C1C] bg-[#161619] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Cloud className="w-3.5 h-3.5 text-[#B91C1C]" aria-hidden="true" />
                  <span>
                    {googleLoading
                      ? 'Connecting Google...'
                      : 'Connect Google Cloud Publishing'}
                  </span>
                </button>
              )}
            </div>

            {authError && (
              <div className="border border-[#B91C1C]/60 bg-[#991B1B]/20 p-3.5 text-xs text-[#FCA5A5] flex items-start gap-2">
                <Lock className="w-4 h-4 shrink-0 text-[#EF4444] mt-0.5" aria-hidden="true" />
                <span>{authError}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/creator/dashboard')}
                className="flex-1 py-3 px-4 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer shadow-lg transition-colors flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>Open Dashboard</span>
              </button>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="py-3 px-4 border border-[#F4F1EA]/20 hover:border-[#F4F1EA]/50 text-[#F4F1EA] text-xs font-medium uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5 pt-2 relative z-10">
            {authError && (
              <div className="border border-[#B91C1C]/60 bg-[#991B1B]/20 p-3.5 text-xs text-[#FCA5A5] flex items-start gap-2">
                <Lock className="w-4 h-4 shrink-0 text-[#EF4444] mt-0.5" aria-hidden="true" />
                <span>{authError}</span>
              </div>
            )}

            {successMsg && (
              <div className="border border-[#10B981]/60 bg-[#065F46]/20 p-3.5 text-xs text-[#6EE7B7] flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#10B981] mt-0.5" aria-hidden="true" />
                <span>{successMsg}</span>
              </div>
            )}

            <button
              type="button"
              disabled={googleLoading || submitting}
              onClick={() => void handleGoogleLogin()}
              className="w-full py-3.5 px-5 bg-[#F4F1EA] hover:bg-white text-[#0E0E10] text-xs font-semibold uppercase tracking-widest inline-flex items-center justify-center gap-2.5 disabled:opacity-40 cursor-pointer shadow-lg transition-all"
            >
              <Cloud className="w-4 h-4 text-[#B91C1C]" aria-hidden="true" />
              <span>
                {googleLoading
                  ? 'Connecting Cloud Account...'
                  : 'Sign in with Google (Cloud Sync)'}
              </span>
            </button>

            <div className="flex items-center gap-3 text-[11px] font-mono uppercase tracking-wider text-[#A8A29E]">
              <span className="h-px flex-1 bg-[#F4F1EA]/12" />
              <span>or passcode access</span>
              <span className="h-px flex-1 bg-[#F4F1EA]/12" />
            </div>

            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="creator-password-input"
                  className="block text-xs font-mono uppercase tracking-wider text-[#A8A29E] mb-2"
                >
                  Password
                </label>

                <div className="relative">
                  <input
                    id="creator-password-input"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder="Enter password"
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    className="w-full pl-4 pr-11 py-3 bg-[#0C0C0E] border border-[#F4F1EA]/20 focus:border-[#B91C1C] focus:ring-1 focus:ring-[#B91C1C] text-sm text-[#F4F1EA] placeholder-[#A8A29E]/40 outline-none transition-all font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A8A29E] hover:text-[#F4F1EA] transition-colors p-1 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || googleLoading || !password.trim()}
                className="w-full py-3.5 px-5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-semibold uppercase tracking-widest inline-flex items-center justify-center gap-2.5 disabled:opacity-40 cursor-pointer shadow-lg shadow-[#B91C1C]/20 transition-all"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? 'Verifying...' : 'Unlock Studio'}</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
