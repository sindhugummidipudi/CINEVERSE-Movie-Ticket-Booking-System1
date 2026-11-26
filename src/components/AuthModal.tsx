import { X } from 'lucide-react';
import type { UserProfile } from '../types';
import { AuthPortalContent } from './AuthPortalView';

export function AuthModal({
  isOpen,
  initialMode = 'login',
  initialIdentifier = '',
  onClose,
  onSignedIn,
}: {
  isOpen: boolean;
  initialMode?: 'login' | 'register';
  initialIdentifier?: string;
  onClose: () => void;
  onSignedIn: (msg: string, user?: UserProfile) => void;
  onError?: (msg: string) => void;
}) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Sign in or create account"
    >
      <div className="relative w-full max-w-5xl bg-[#0D0C0F] border border-white/15 rounded-2xl p-6 sm:p-8 shadow-2xl my-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign-in dialog"
          className="absolute top-4 right-4 z-10 p-2 rounded-lg text-[#A9A299] hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <AuthPortalContent
          initialMode={initialMode}
          initialIdentifier={initialIdentifier}
          isModal
          onSuccess={(user, msg) => {
            onSignedIn(msg, user);
            onClose();
          }}
        />
      </div>
    </div>
  );
}
