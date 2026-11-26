import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { parseJsonResponse } from '../lib/http';
import type { BookingRecord } from '../types';
import type { PendingCheckout } from './SeatSelectionView';

type PayMethod = 'phonepe' | 'gpay' | 'paytm' | 'upi';

export function PaymentView({
  checkout,
  onBack,
  onOpenAuthModal,
  onSuccess,
  onError,
}: {
  checkout: PendingCheckout;
  onBack: () => void;
  onOpenAuthModal: () => void;
  onSuccess: (booking: BookingRecord) => void;
  onError: (msg: string) => void;
}) {
  const { isAuthenticated, profile, authFetch } = useAuth();
  const [method, setMethod] = useState<PayMethod>('phonepe');

  // Direct Admin UPI Payment state
  const [upiId, setUpiId] = useState('');
  const [upiReference, setUpiReference] = useState('');
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [upiQr, setUpiQr] = useState<{
    upiUri: string;
    qrDataUrl: string;
    merchantUpiId: string;
    merchantName: string;
  } | null>(null);
  const [qrLoading, setQrLoading] = useState(false);

  // Ticket delivery info
  const [deliveryEmail, setDeliveryEmail] = useState(profile?.email || '');
  const [deliveryPhone, setDeliveryPhone] = useState(profile?.phone || '');

  const [processing, setProcessing] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      if (!deliveryEmail) setDeliveryEmail(profile.email || '');
      if (!deliveryPhone) setDeliveryPhone(profile.phone || '');
    }
  }, [profile, deliveryEmail, deliveryPhone]);

  const cleanUpiRef = upiReference.trim().replace(/[^a-zA-Z0-9-]/g, '');
  const upiReadyToIssue = cleanUpiRef.length >= 8 && paymentConfirmed;

  // Fetch public merchant UPI settings even before sign-in so user sees direct admin payment receiver
  useEffect(() => {
    if (isAuthenticated) return;
    let active = true;
    fetch('/api/payment-settings')
      .then((res) => parseJsonResponse<{ merchantUpiId: string; merchantName: string }>(res))
      .then((parsed) => {
        if (active && parsed.ok && parsed.data) {
          setUpiQr((prev) =>
            prev || {
              upiUri: '',
              qrDataUrl: '',
              merchantUpiId: parsed.data!.merchantUpiId,
              merchantName: parsed.data!.merchantName,
            }
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  // Generate dynamic scannable UPI QR code when signed in
  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    setQrLoading(true);
    authFetch('/api/payments/upi-qr', {
      method: 'POST',
      body: JSON.stringify({
        amount: checkout.totalAmount,
        reference: `SHOW-${checkout.payload.show.id}`,
        provider: method,
      }),
    })
      .then((res) =>
        parseJsonResponse<{
          upiUri: string;
          qrDataUrl: string;
          merchantUpiId: string;
          merchantName: string;
        }>(res)
      )
      .then((parsed) => {
        if (active && parsed.ok && parsed.data) {
          setUpiQr(parsed.data);
        }
      })
      .catch((err) => console.error('Failed to generate UPI QR:', err))
      .finally(() => {
        if (active) setQrLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, method, checkout.totalAmount, checkout.payload.show.id, authFetch]);

  const handleCopyUpi = async () => {
    const target = upiQr?.merchantUpiId || '6301719690@ybl';
    try {
      await navigator.clipboard.writeText(target);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentError(null);

    if (!isAuthenticated) {
      onOpenAuthModal();
      return;
    }

    if (upiId.trim() && !upiId.includes('@')) {
      setPaymentError('Please enter a valid UPI ID (e.g., name@ybl or name@okaxis).');
      return;
    }
    if (cleanUpiRef.length < 8) {
      setPaymentError(
        'Please scan & pay first, then enter your 8+ character UPI UTR / Transaction Reference ID.'
      );
      return;
    }
    if (!paymentConfirmed) {
      setPaymentError(
        'Please confirm that you have paid the ticket amount directly to the Admin UPI account.'
      );
      return;
    }

    setProcessing(true);
    try {
      const res = await authFetch('/api/bookings/checkout', {
        method: 'POST',
        body: JSON.stringify({
          showId: checkout.payload.show.id,
          seatIds: checkout.selectedSeats.map((s) => s.id),
          paymentMethod: method,
          deliveryEmail,
          deliveryPhone,
          upiReference: cleanUpiRef,
          paymentConfirmed,
        }),
      });
      const parsed = await parseJsonResponse<{ booking: BookingRecord }>(res);
      if (!parsed.ok || !parsed.data?.booking) {
        const errMsg = parsed.errorMessage || 'Payment verification failed. Please try again.';
        setPaymentError(errMsg);
        onError(errMsg);
        return;
      }

      onSuccess(parsed.data.booking);
    } catch (err) {
      console.error('Payment request failed:', err);
      setPaymentError('Network error while confirming reservation.');
      onError('Network error while confirming reservation.');
    } finally {
      setProcessing(false);
    }
  };

  const methodOptions: Array<{
    id: PayMethod;
    label: string;
    icon: typeof Smartphone;
  }> = [
    { id: 'phonepe', label: 'PhonePe', icon: Smartphone },
    { id: 'gpay', label: 'Google Pay', icon: Smartphone },
    { id: 'paytm', label: 'Paytm', icon: Smartphone },
    { id: 'upi', label: 'Any UPI QR', icon: QrCode },
  ];

  const activeAdminUpi = upiQr?.merchantUpiId || '6301719690@ybl';
  const activeAdminName = upiQr?.merchantName || 'CINEVERSE Theatres';

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 pb-20 space-y-8">
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-[#C8C2B8] hover:text-[#D4AF37] mb-3 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Seat Map
        </button>
        <h1 className="font-display text-4xl font-semibold text-[#F5F2EB]">
          Direct UPI Payment & Ticket Issue
        </h1>
      </div>

      {/* Direct Admin Payment Notice */}
      <div className="flex items-start gap-3 p-4 rounded-xl bg-[#1A161D] border border-[#D4AF37]/35 text-sm text-[#E5DFD5]">
        <ShieldCheck className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
        <div>
          <p className="font-medium text-[#F5F2EB]">
            Direct Payment to Official Admin Account ({activeAdminName})
          </p>
          <p className="mt-0.5 text-xs text-[#B5AEA4]">
            All ticket payments go directly to the verified Admin UPI ID{' '}
            <span className="font-mono text-[#D4AF37] font-semibold">
              {activeAdminUpi}
            </span>
            . Scan the QR code with PhonePe, Google Pay, or Paytm, then enter your
            UTR reference number to receive your QR e-ticket.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handlePay}
          className="lg:col-span-7 bg-[#141216] border border-white/10 rounded-2xl p-6 space-y-6"
        >
          <div>
            <p className="text-xs font-medium text-[#D4AF37] mb-3">
              Select Direct UPI App
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {methodOptions.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMethod(item.id)}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      method === item.id
                        ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#D4AF37]'
                        : 'bg-[#0C0B0E] border-white/10 text-[#C8C2B8] hover:border-white/25'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Direct Admin UPI QR & Transfer Card */}
          <div className="p-4 sm:p-5 rounded-xl bg-[#0C0B0E] border border-white/10 space-y-5">
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="w-40 h-40 rounded-xl bg-[#141216] border border-white/10 flex items-center justify-center shrink-0 overflow-hidden">
                {!isAuthenticated ? (
                  <span className="text-[11px] text-[#9C958B] text-center px-3">
                    Sign in to load your live payment QR
                  </span>
                ) : qrLoading ? (
                  <div className="w-32 h-32 rounded bg-white/10 animate-pulse" />
                ) : upiQr?.qrDataUrl ? (
                  <img
                    src={upiQr.qrDataUrl}
                    alt="Direct Admin UPI payment QR code"
                    className="w-36 h-36 rounded-lg"
                  />
                ) : (
                  <QrCode className="w-10 h-10 text-[#D4AF37]" />
                )}
              </div>

              <div className="flex-1 space-y-2.5 text-center sm:text-left">
                <p className="text-xs font-medium text-[#D4AF37]">
                  Step 1 · Pay Directly to Admin UPI (
                  {method === 'phonepe'
                    ? 'PhonePe'
                    : method === 'gpay'
                      ? 'Google Pay'
                      : method === 'paytm'
                        ? 'Paytm'
                        : 'UPI QR'}
                  )
                </p>
                <p className="font-mono tabular-nums text-2xl font-semibold text-[#F5F2EB]">
                  ${checkout.totalAmount.toFixed(2)}
                </p>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <span className="text-xs text-[#A9A299]">
                    Admin UPI:{' '}
                    <span className="font-mono text-[#F5F2EB] font-semibold">
                      {activeAdminUpi}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 border border-white/10 text-[11px] text-[#D4AF37] hover:border-[#D4AF37]/50 cursor-pointer"
                  >
                    {copiedUpi ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy
                      </>
                    )}
                  </button>
                </div>

                {upiQr?.upiUri && upiQr.upiUri.startsWith('upi://pay?') && (
                  <a
                    href={upiQr.upiUri}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-xs font-medium text-[#D4AF37] hover:bg-[#D4AF37]/25 transition-colors"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    Open UPI / PhonePe App
                  </a>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-white/10 space-y-3">
              <p className="text-xs font-medium text-[#D4AF37]">
                Step 2 · Enter UTR / Transaction Reference to Issue Ticket
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#B5AEA4] mb-1">
                    UPI UTR / Transaction ID (Required)
                  </label>
                  <input
                    type="text"
                    value={upiReference}
                    onChange={(e) => setUpiReference(e.target.value)}
                    placeholder="e.g., 432198765432"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#141216] border border-white/10 font-mono text-sm text-[#F5F2EB] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#B5AEA4] mb-1">
                    Your Paying UPI ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="9876543210@ybl"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#141216] border border-white/10 text-sm text-[#F5F2EB] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#D6D0C6] cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={paymentConfirmed}
                  onChange={(e) => setPaymentConfirmed(e.target.checked)}
                  className="mt-0.5 accent-[#D4AF37]"
                />
                <span>
                  I have paid the exact ticket total directly to{' '}
                  <span className="font-mono text-[#D4AF37]">{activeAdminUpi}</span>{' '}
                  and entered my genuine UTR transaction reference.
                </span>
              </label>
            </div>
          </div>

          {/* Ticket Delivery Details */}
          <div className="pt-4 border-t border-white/10 space-y-3">
            <p className="text-xs font-medium text-[#D4AF37]">
              Send Digital QR Ticket To
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#B5AEA4] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  value={deliveryEmail}
                  onChange={(e) => setDeliveryEmail(e.target.value)}
                  placeholder="patron@example.com"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#0C0B0E] border border-white/10 text-sm text-[#F5F2EB] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#B5AEA4] mb-1">
                  WhatsApp / 10-Digit Mobile
                </label>
                <input
                  type="tel"
                  value={deliveryPhone}
                  onChange={(e) => setDeliveryPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#0C0B0E] border border-white/10 text-sm text-[#F5F2EB] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>
          </div>

          {paymentError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              <span>{paymentError}</span>
            </div>
          )}

          {!isAuthenticated ? (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="w-full py-3.5 px-5 rounded-xl bg-[#D4AF37] text-[#0A090C] font-semibold text-sm hover:bg-[#E5C150] transition-colors cursor-pointer"
            >
              Sign In / Create Account to Pay & Get Ticket
            </button>
          ) : (
            <button
              type="submit"
              disabled={processing || !upiReadyToIssue}
              className="w-full flex items-center justify-center gap-2 py-3.5 px-5 rounded-xl bg-[#D4AF37] text-[#0A090C] font-semibold text-sm hover:bg-[#E5C150] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              {processing
                ? 'Verifying Payment & Issuing Ticket...'
                : !upiReadyToIssue
                  ? 'Scan QR, Enter UTR & Confirm Payment First'
                  : `Confirm Direct Payment & Issue Ticket ($${checkout.totalAmount.toFixed(2)})`}
            </button>
          )}
        </form>

        {/* Order Summary */}
        <aside className="lg:col-span-5 bg-[#141216] border border-white/10 rounded-2xl p-6 space-y-4">
          <div className="border-b border-white/10 pb-4">
            <p className="text-xs text-[#D4AF37] font-medium">Order Review</p>
            <h2 className="mt-1 font-display text-2xl font-semibold text-[#F5F2EB]">
              {checkout.payload.movie.title}
            </h2>
            <p className="mt-1 text-xs text-[#A9A299]">
              {checkout.payload.theatre.name} · {checkout.payload.screen.name}
            </p>
            <p className="mt-1 font-mono tabular-nums text-xs text-[#D6D0C6]">
              {checkout.payload.show.showDate} at {checkout.payload.show.showTime}
            </p>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-[#B5AEA4]">
              <span>Seats ({checkout.selectedSeats.length})</span>
              <span className="font-mono text-[#F5F2EB]">
                {checkout.selectedSeats.map((s) => s.seatCode).join(', ')}
              </span>
            </div>
            <div className="flex justify-between text-[#B5AEA4]">
              <span>Ticket Subtotal</span>
              <span className="font-mono tabular-nums">
                ${checkout.subtotal.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between text-[#B5AEA4]">
              <span>Convenience Fee</span>
              <span className="font-mono tabular-nums">
                ${checkout.convenienceFee.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between text-[#B5AEA4]">
              <span>Applicable Taxes</span>
              <span className="font-mono tabular-nums">
                ${checkout.taxes.toFixed(2)}
              </span>
            </div>
            <div className="pt-3 border-t border-white/10 flex justify-between text-base font-semibold text-[#F5F2EB]">
              <span>Total Payable</span>
              <span className="font-mono tabular-nums text-[#D4AF37]">
                ${checkout.totalAmount.toFixed(2)}
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
