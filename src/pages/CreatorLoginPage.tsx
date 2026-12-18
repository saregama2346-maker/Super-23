import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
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
    user,
    isCreator,
    signInWithPassword,
    signInWithGoogle,
    signOutUser,
  } = useUniverse();

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showGoogleOption, setShowGoogleOption] = useState(false);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await signInWithPassword(password);
      if (res.success) {
        setSuccessMsg('Passcode verified! Redirecting to Creator Dashboard...');
        setTimeout(() => {
          onNavigate('/creator/dashboard');
        }, 600);
      } else {
        setAuthError(res.error || 'Invalid creator password.');
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Authentication encountered an unexpected error.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickFill = (code: string) => {
    setPassword(code);
    setAuthError(null);
  };

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      onNavigate('/creator/dashboard');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to sign in with Google.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-lg border border-[#F4F1EA]/15 bg-[#141417]/95 shadow-2xl p-8 sm:p-10 space-y-6 relative overflow-hidden backdrop-blur-md">
        {/* Subtle chromatic ambient background accent */}
        <div className="absolute -top-24 -right-24 w-60 h-60 bg-gradient-to-br from-[#B91C1C]/20 via-[#8B5CF6]/15 to-transparent rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-60 h-60 bg-gradient-to-tr from-[#06B6D4]/15 via-[#F59E0B]/10 to-transparent rounded-full blur-3xl pointer-events-none" />

        {/* Header with Colorful Manga Universe Emblem */}
        <div className="flex flex-col items-center text-center space-y-3 relative z-10">
          <div className="p-2 rounded-2xl bg-gradient-to-br from-[#1C1917] to-[#0C0A09] border border-[#F4F1EA]/15 shadow-inner">
            <ColorfulLogo size="md" glow animated />
          </div>
          <p className="text-[11px] font-mono tracking-widest uppercase text-[#B91C1C] flex items-center gap-1.5 justify-center">
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Master Creator Clearance</span>
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#F4F1EA] tracking-wide">
            Creator Studio
          </h1>
          <p className="text-xs sm:text-sm text-[#A8A29E] leading-relaxed max-w-sm">
            Enter your creator passcode to unlock full editorial control over 
            manuscripts, volumes, characters, and site configuration.
          </p>
        </div>

        {!authReady ? (
          <div className="h-16 bg-[#0E0E10] border border-[#F4F1EA]/10 animate-pulse rounded" />
        ) : isCreator ? (
          /* Already Verified / Logged In State */
          <div className="space-y-5 pt-2 relative z-10">
            <div className="border border-[#10B981]/30 bg-[#0E0E10] p-4 space-y-1.5 rounded">
              <div className="flex items-center gap-2 text-xs font-mono text-[#34D399]">
                <ShieldCheck className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                <span>Creator Clearance Verified &amp; Active</span>
              </div>
              <p className="text-xs text-[#A8A29E]">
                Logged in as <span className="text-[#F4F1EA] font-mono">{user?.email || 'Daksh (Creator Master)'}</span>
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/creator/dashboard')}
                className="flex-1 py-3 px-4 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer shadow-lg transition-colors flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>Open Creator Dashboard</span>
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
          /* Direct Password Login Form (No Email Required) */
          <div className="space-y-5 pt-2 relative z-10">
            {authError && (
              <div className="border border-[#B91C1C]/60 bg-[#991B1B]/20 p-3.5 text-xs text-[#FCA5A5] flex items-start gap-2 rounded">
                <Lock className="w-4 h-4 shrink-0 text-[#EF4444] mt-0.5" aria-hidden="true" />
                <span>{authError}</span>
              </div>
            )}

            {successMsg && (
              <div className="border border-[#10B981]/60 bg-[#065F46]/20 p-3.5 text-xs text-[#6EE7B7] flex items-start gap-2 rounded">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#10B981] mt-0.5" aria-hidden="true" />
                <span>{successMsg}</span>
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-[#A8A29E] mb-2 flex items-center justify-between">
                  <span>Creator Password / Passcode</span>
                  <span className="text-[10px] text-[#A8A29E]/70 font-sans normal-case">
                    No email address required
                  </span>
                </label>

                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder="Enter creator password..."
                    autoFocus
                    required
                    className="w-full pl-4 pr-11 py-3 bg-[#0C0C0E] border border-[#F4F1EA]/20 focus:border-[#B91C1C] focus:ring-1 focus:ring-[#B91C1C] text-sm text-[#F4F1EA] placeholder-[#A8A29E]/40 outline-none transition-all font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A8A29E] hover:text-[#F4F1EA] transition-colors p-1"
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

              {/* Quick Preset Buttons */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-[11px] font-mono text-[#A8A29E]/70">Master Keys:</span>
                <button
                  type="button"
                  onClick={() => handleQuickFill('Daksh2026')}
                  className="px-2.5 py-1 text-[11px] font-mono bg-[#0E0E10] border border-[#F4F1EA]/15 hover:border-[#F4F1EA]/40 text-[#F4F1EA] rounded cursor-pointer transition-colors"
                >
                  Daksh2026
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFill('MemoryThief2026')}
                  className="px-2.5 py-1 text-[11px] font-mono bg-[#0E0E10] border border-[#F4F1EA]/15 hover:border-[#F4F1EA]/40 text-[#F4F1EA] rounded cursor-pointer transition-colors"
                >
                  MemoryThief2026
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting || !password.trim()}
                className="w-full py-3.5 px-5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-semibold uppercase tracking-widest inline-flex items-center justify-center gap-2.5 disabled:opacity-40 cursor-pointer shadow-lg shadow-[#B91C1C]/20 transition-all"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                <span>
                  {submitting ? 'Verifying Clearance...' : 'Unlock Creator Studio'}
                </span>
              </button>
            </form>

            {/* Note regarding Vercel deployment compatibility */}
            <div className="p-3 bg-[#0E0E10]/80 border border-[#F4F1EA]/10 text-[11px] text-[#A8A29E] space-y-1">
              <p className="font-mono text-[#F4F1EA] text-[10px] uppercase tracking-wider">
                Universal Deployment Support
              </p>
              <p>
                This direct password unlock runs everywhere without Google OAuth domain restrictions,
                including on Vercel (<span className="text-[#06B6D4] font-mono">daksh-sharma-ten.vercel.app</span>)
                and external phones or tablets.
              </p>
            </div>

            {/* Optional Collapsible Google Sign-In */}
            <div className="pt-2 border-t border-[#F4F1EA]/10">
              <button
                type="button"
                onClick={() => setShowGoogleOption(!showGoogleOption)}
                className="text-[11px] text-[#A8A29E] hover:text-[#F4F1EA] transition-colors underline cursor-pointer"
              >
                {showGoogleOption ? 'Hide Google Sign-In option' : 'Optional: Sign in with Google instead'}
              </button>

              {showGoogleOption && (
                <div className="mt-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleGoogleLogin()}
                    className="w-full py-2.5 px-4 border border-[#F4F1EA]/20 hover:border-[#F4F1EA]/40 bg-[#0E0E10] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign in with Google Account</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
