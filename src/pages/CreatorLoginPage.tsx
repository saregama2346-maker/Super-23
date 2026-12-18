import React, { useState } from 'react';
import { Lock, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { useUniverse } from '../context/UniverseContext';

interface CreatorLoginPageProps {
  onNavigate: (path: string) => void;
}

export const CreatorLoginPage: React.FC<CreatorLoginPageProps> = ({
  onNavigate,
}) => {
  const { authReady, user, isCreator, signInWithGoogle, signOutUser } =
    useUniverse();
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const handleLogin = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to sign in with Google.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-20">
      <div className="border border-[#F4F1EA]/15 bg-[#161619] p-8 sm:p-10 space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
            Restricted Publishing Access
          </p>
          <h1 className="font-editorial text-4xl font-semibold text-[#F4F1EA]">
            Creator Studio Login
          </h1>
          <p className="text-sm text-[#A8A29E] leading-relaxed">
            Authentication is enforced via Firebase Authentication and
            server-side Firestore security rules. Only authorized creator accounts
            can upload manuscripts, unlock volumes, or edit universe records.
          </p>
        </div>

        {!authReady ? (
          <div className="h-12 bg-[#0E0E10] border border-[#F4F1EA]/10 animate-pulse" />
        ) : user && isCreator ? (
          <div className="space-y-5 pt-2">
            <div className="border border-[#F4F1EA]/15 bg-[#0E0E10] p-4 space-y-1">
              <div className="flex items-center gap-2 text-xs font-mono text-[#F4F1EA]">
                <ShieldCheck className="w-4 h-4 text-[#B91C1C]" aria-hidden="true" />
                <span>Creator Clearance Verified</span>
              </div>
              <p className="text-xs text-[#A8A29E]">{user.email}</p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/creator/dashboard')}
                className="flex-1 py-3 px-4 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
              >
                Open Creator Dashboard
              </button>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="py-3 px-4 border border-[#F4F1EA]/20 hover:border-[#F4F1EA]/50 text-[#F4F1EA] text-xs font-medium uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : user && !isCreator ? (
          <div className="space-y-5 pt-2">
            <div className="border border-[#B91C1C]/40 bg-[#0E0E10] p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-mono text-[#B91C1C]">
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>Reader Account — Creator Access Denied</span>
              </div>
              <p className="text-xs text-[#A8A29E] leading-relaxed">
                Signed in as <span className="text-[#F4F1EA]">{user.email}</span>,
                which does not hold creator permissions in Firestore.
              </p>
              <p className="text-[11px] font-mono text-[#A8A29E]/80 break-all">
                UID: {user.uid}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void signOutUser()}
              className="w-full py-3 px-4 border border-[#F4F1EA]/20 hover:border-[#B91C1C] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Sign Out and Switch Account</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4 pt-2">
            {authError && (
              <div className="border border-[#B91C1C]/40 bg-[#991B1B]/15 p-3 text-xs text-[#F4F1EA]">
                {authError}
              </div>
            )}

            <button
              type="button"
              disabled={signingIn}
              onClick={() => void handleLogin()}
              className="w-full py-3.5 px-5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider inline-flex items-center justify-center gap-2.5 disabled:opacity-50 cursor-pointer"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              <span>
                {signingIn ? 'Authenticating...' : 'Sign in with Creator Google Account'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
