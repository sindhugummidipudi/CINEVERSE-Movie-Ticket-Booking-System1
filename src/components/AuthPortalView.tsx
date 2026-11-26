import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarCheck,
  Eye,
  EyeOff,
  Film,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { UserProfile } from '../types';

const CITIES = ['Hyderabad', 'Chennai', 'Bengaluru', 'Mumbai', 'New Delhi'];

function formatAuthError(err: unknown): {
  message: string;
  isDomainIssue: boolean;
} {
  const code = (err as { code?: string })?.code || '';
  const rawMessage = err instanceof Error ? err.message : '';

  if (
    code === 'auth/unauthorized-domain' ||
    rawMessage.includes('auth/unauthorized-domain')
  ) {
    return {
      isDomainIssue: true,
      message:
        'Google Sign-In is not enabled on this link yet. Please use Email/Mobile & Password Sign In or Create Account — it works on every domain for both patrons and admin.',
    };
  }
  if (code === 'auth/popup-blocked' || rawMessage.includes('popup-blocked')) {
    return {
      isDomainIssue: false,
      message:
        'Your browser blocked the Google popup. Please allow popups for this site or use Email/Mobile & Password above.',
    };
  }
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request'
  ) {
    return {
      isDomainIssue: false,
      message: 'Google sign-in was cancelled. Try again or use Email/Mobile & Password.',
    };
  }
  return {
    isDomainIssue: false,
    message: rawMessage || 'Sign-in could not be completed.',
  };
}

interface AuthPortalContentProps {
  initialMode?: 'login' | 'register';
  initialIdentifier?: string;
  onSuccess: (user: UserProfile, message: string) => void;
  onBack?: () => void;
  isModal?: boolean;
}

export function AuthPortalContent({
  initialMode = 'login',
  initialIdentifier = '',
  onSuccess,
  onBack,
  isModal = false,
}: AuthPortalContentProps) {
  const { signInWithGoogle, loginWithEmail, registerWithEmail } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isDomainIssue, setIsDomainIssue] = useState(false);
  const [heroImgError, setHeroImgError] = useState(false);

  // Login fields
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Register fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [preferredCity, setPreferredCity] = useState('Hyderabad');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  const loginPasswordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMode(initialMode);
    setLocalError(null);
    setIsDomainIssue(false);
  }, [initialMode]);

  useEffect(() => {
    if (initialIdentifier) {
      setIdentifier(initialIdentifier);
    }
  }, [initialIdentifier]);

  const handleGoogleLogin = async () => {
    setLocalError(null);
    setIsDomainIssue(false);
    setSubmitting(true);
    try {
      const user = await signInWithGoogle();
      if (user) {
        onSuccess(
          user,
          user.role === 'admin'
            ? `Welcome back, Admin (${user.name}).`
            : `Welcome back, ${user.name}.`
        );
      }
    } catch (err: unknown) {
      const parsed = formatAuthError(err);
      setLocalError(parsed.message);
      setIsDomainIssue(parsed.isDomainIssue);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setIsDomainIssue(false);

    if (mode === 'register') {
      const phoneDigits = phone.replace(/\D/g, '');
      const normalizedTen =
        phoneDigits.length >= 10 ? phoneDigits.slice(-10) : phoneDigits;
      if (normalizedTen.length !== 10) {
        setLocalError('Please enter a valid 10-digit mobile number.');
        return;
      }
      if (regPassword.length < 6) {
        setLocalError('Password must be at least 6 characters.');
        return;
      }
      if (regPassword !== confirmPassword) {
        setLocalError('Password and Confirm Password do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        const user = await registerWithEmail({
          name,
          email,
          password: regPassword,
          phone,
          preferredCity,
        });
        setRegPassword('');
        setConfirmPassword('');
        onSuccess(
          user,
          user.role === 'admin'
            ? `Administrator account ready! Welcome, ${user.name}.`
            : `Account created! Welcome, ${user.name}.`
        );
      } else {
        const user = await loginWithEmail(identifier, loginPassword);
        setLoginPassword('');
        onSuccess(
          user,
          user.role === 'admin'
            ? `Welcome back, Admin (${user.name}).`
            : `Welcome back, ${user.name}.`
        );
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Authentication failed.';
      setLocalError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
      {/* Left Editorial Column */}
      <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
        <div className="space-y-4">
          {onBack && !isModal && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 text-xs font-medium text-[#B5AEA4] hover:text-[#D4AF37] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Cinemas
            </button>
          )}

          <p className="text-xs font-medium text-[#D4AF37] tracking-wide">
            CINEVERSE · Cinema Ticket Portal
          </p>

          <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#F5F2EB] leading-[1.08] [text-wrap:balance]">
            Sign in to manage your screenings.
          </h1>

          <p className="text-sm sm:text-base text-[#B5AEA4] leading-relaxed max-w-xl">
            Create a free patron account or sign in to browse now-showing releases,
            reserve real-time auditorium seats, and keep every QR e-ticket saved
            permanently.
          </p>
        </div>

        {/* Clean Cinematic Media Frame */}
        <div className="relative aspect-[16/9] rounded-2xl overflow-hidden border border-white/10 bg-[#141216]">
          {!heroImgError ? (
            <img
              src="/src/assets/images/hero_solstice_protocol_1795697501019.jpg"
              alt="Cineverse auditorium screening preview"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgError(true)}
              className="w-full h-full object-cover object-center"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#231926] via-[#141216] to-[#0A090C]">
              <Film className="w-10 h-10 text-[#D4AF37]" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A090C]/90 via-[#0A090C]/25 to-transparent" />
          <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-4 text-xs">
            <span className="font-medium text-[#F5F2EB]">
              Dolby Atmos & IMAX Laser Auditorium Booking
            </span>
            <span className="font-mono text-[#D4AF37] whitespace-nowrap">
              Instant QR Pass
            </span>
          </div>
        </div>

        {/* Bottom Highlights */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-white/10">
          <div className="flex items-start gap-3">
            <CalendarCheck className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-[#F5F2EB]">
                Saved Bookings
              </p>
              <p className="mt-0.5 text-xs text-[#9C958B] leading-relaxed">
                All upcoming & past QR tickets stay synced to your profile.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-[#F5F2EB]">
                Private & Direct Pay
              </p>
              <p className="mt-0.5 text-xs text-[#9C958B] leading-relaxed">
                Salted password security and direct admin UPI ticket verification.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Form Card */}
      <div className="lg:col-span-6 flex items-center">
        <div className="w-full bg-[#141216] border border-white/15 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5">
          {/* Segmented Sign In / Create Account Toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0C0B0E] border border-white/10">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setLocalError(null);
                setIsDomainIssue(false);
              }}
              className={`py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#D4AF37] text-[#0A090C]'
                  : 'text-[#B5AEA4] hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setLocalError(null);
                setIsDomainIssue(false);
              }}
              className={`py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-[#D4AF37] text-[#0A090C]'
                  : 'text-[#B5AEA4] hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>

          <div>
            <h2 className="font-display text-3xl font-semibold text-[#F5F2EB]">
              {mode === 'login' ? 'Patron Sign In' : 'Create Patron Account'}
            </h2>
            <p className="mt-1 text-xs text-[#B5AEA4] leading-relaxed">
              {mode === 'login'
                ? 'Enter your registered email or 10-digit mobile number and password.'
                : 'Register once so your profile, payments, and tickets remain saved.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'login' ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#D6D0C6] mb-1.5">
                    Email Address or 10-Digit Mobile
                  </label>
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    required
                    placeholder="patron@example.com or 9876543210"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0B0E] border border-white/15 text-sm text-[#F5F2EB] placeholder:text-[#706A62] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#D6D0C6] mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      ref={loginPasswordRef}
                      type={showLoginPassword ? 'text' : 'password'}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                      minLength={6}
                      placeholder="Enter your password"
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#0C0B0E] border border-white/15 text-sm text-[#F5F2EB] placeholder:text-[#706A62] focus:outline-none focus:border-[#D4AF37]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((v) => !v)}
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9C958B] hover:text-[#F5F2EB]"
                    >
                      {showLoginPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#D6D0C6] mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    minLength={2}
                    placeholder="e.g. Aarav Reddy"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0B0E] border border-white/15 text-sm text-[#F5F2EB] placeholder:text-[#706A62] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#D6D0C6] mb-1.5">
                      10-Digit Mobile (India)
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                      placeholder="9876543210"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0B0E] border border-white/15 text-sm font-mono text-[#F5F2EB] placeholder:text-[#706A62] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#D6D0C6] mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      placeholder="patron@example.com"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0B0E] border border-white/15 text-sm text-[#F5F2EB] placeholder:text-[#706A62] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#D6D0C6] mb-1.5">
                      Password (min 6 chars)
                    </label>
                    <div className="relative">
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        required
                        minLength={6}
                        placeholder="Create password"
                        className="w-full pl-3.5 pr-9 py-2.5 rounded-xl bg-[#0C0B0E] border border-white/15 text-sm text-[#F5F2EB] placeholder:text-[#706A62] focus:outline-none focus:border-[#D4AF37]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((v) => !v)}
                        aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9C958B] hover:text-[#F5F2EB]"
                      >
                        {showRegPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#D6D0C6] mb-1.5">
                      Confirm Password
                    </label>
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={6}
                      placeholder="Re-enter password"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0B0E] border border-white/15 text-sm text-[#F5F2EB] placeholder:text-[#706A62] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#D6D0C6] mb-1.5">
                    Preferred City
                  </label>
                  <select
                    value={preferredCity}
                    onChange={(e) => setPreferredCity(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0B0E] border border-white/15 text-sm text-[#F5F2EB] focus:outline-none focus:border-[#D4AF37]"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {localError && (
              <div
                role="alert"
                className={`text-xs rounded-xl px-3.5 py-2.5 space-y-2 border ${
                  isDomainIssue
                    ? 'text-[#F5E7C4] bg-[#241B0D] border-[#D4AF37]/40'
                    : 'text-red-300 bg-red-950/50 border-red-500/30'
                }`}
              >
                <p className="leading-relaxed">{localError}</p>
                {mode === 'login' &&
                  !isDomainIssue &&
                  localError.toLowerCase().includes('invalid email/mobile or password') && (
                    <button
                      type="button"
                      onClick={() => {
                        if (identifier.includes('@')) {
                          setEmail(identifier.trim());
                        } else if (identifier.replace(/\D/g, '').length === 10) {
                          setPhone(identifier.replace(/\D/g, ''));
                        }
                        setMode('register');
                        setLocalError(null);
                      }}
                      className="inline-flex items-center px-3 py-1 rounded-lg bg-[#D4AF37] text-[#0A090C] font-semibold text-[11px] hover:bg-[#E5C150] cursor-pointer"
                    >
                      New here? Create Account now
                    </button>
                  )}
                {mode === 'register' &&
                  localError.toLowerCase().includes('already exists') && (
                    <button
                      type="button"
                      onClick={() => {
                        setIdentifier(email || phone);
                        setMode('login');
                        setLocalError(null);
                      }}
                      className="inline-flex items-center px-3 py-1 rounded-lg bg-[#D4AF37] text-[#0A090C] font-semibold text-[11px] hover:bg-[#E5C150] cursor-pointer"
                    >
                      Switch to Sign In
                    </button>
                  )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl bg-[#D4AF37] text-[#0A090C] font-semibold text-sm hover:bg-[#E5C150] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'register'
                  ? 'Create Account & Enter Cineverse'
                  : 'Sign In to Cineverse'}
            </button>
          </form>

          <p className="text-center text-xs text-[#A9A299]">
            {mode === 'login' ? (
              <>
                New patron?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setLocalError(null);
                  }}
                  className="font-semibold text-[#D4AF37] hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already registered?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setLocalError(null);
                  }}
                  className="font-semibold text-[#D4AF37] hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </p>

          <div className="flex items-center gap-3 text-[11px] text-[#8E877E]">
            <div className="flex-1 h-px bg-white/10" />
            <span>OR</span>
            <div className="flex-1 h-px bg-white/10" />
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogleLogin}
            className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl bg-[#0C0B0E] border border-white/15 text-[#F5F2EB] font-medium text-xs hover:border-[#D4AF37]/60 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <svg className="w-4 h-4 text-[#D4AF37] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            Continue with Google
          </button>
        </div>
      </div>
    </div>
  );
}

export function AuthPortalView({
  initialMode = 'login',
  initialIdentifier = '',
  onSuccess,
  onBack,
}: {
  initialMode?: 'login' | 'register';
  initialIdentifier?: string;
  onSuccess: (user: UserProfile, message: string) => void;
  onBack: () => void;
}) {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 pb-20">
      <AuthPortalContent
        initialMode={initialMode}
        initialIdentifier={initialIdentifier}
        onSuccess={onSuccess}
        onBack={onBack}
      />
    </div>
  );
}
