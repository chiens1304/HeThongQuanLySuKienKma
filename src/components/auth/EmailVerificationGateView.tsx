import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  LogOut,
  RefreshCw,
  Send,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const EmailVerificationGateView: React.FC = () => {
  const {
    unverifiedGateUser,
    checkEmailVerificationNow,
    resendVerificationEmail,
    logout,
  } = useApp();

  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(0);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Bộ đếm ngược khóa nút "Gửi lại email xác thực" 60 giây
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  if (!unverifiedGateUser) return null;

  const handleVerifiedClick = async () => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setChecking(true);
    try {
      const verified = await checkEmailVerificationNow();
      if (!verified) {
        setErrorMsg(
          'Tài khoản của bạn vẫn chưa được xác thực. Vui lòng mở hộp thư Outlook trường (@actvn.edu.vn), kiểm tra cả mục Junk Email / Thư rác và bấm vào đường dẫn kích hoạt trước khi thử lại.'
        );
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể kiểm tra trạng thái xác thực email.'
      );
    } finally {
      setChecking(false);
    }
  };

  const handleResendClick = async () => {
    if (cooldownSeconds > 0 || resending) return;
    setErrorMsg(null);
    setFeedbackMsg(null);
    setResending(true);
    try {
      await resendVerificationEmail();
      setCooldownSeconds(60);
      setFeedbackMsg(
        `Đã gửi lại email xác thực tới ${unverifiedGateUser.email}. Vui lòng kiểm tra hộp thư đến và mục Junk Email / Thư rác.`
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể gửi lại email xác thực.'
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center p-4 sm:p-6">
      <div className="max-w-md w-full mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
        <img
          src="/assets/aistudio/logo_h_c_vi_n_c502f5c5.png"
          alt="Logo Học viện Kỹ thuật Mật mã"
          className="w-14 h-14 object-contain mb-4"
        />

        <h1 className="text-xl font-bold text-slate-900 tracking-tight mb-2">
          {unverifiedGateUser.isInvalidDomain
            ? 'Email không thuộc tên miền Học viện'
            : 'Chờ xác thực email trường (@actvn.edu.vn)'}
        </h1>

        {unverifiedGateUser.isInvalidDomain ? (
          <div
            role="alert"
            className="mb-6 bg-red-50 border border-red-200 rounded-xl p-4 text-xs text-red-800 leading-relaxed"
          >
            Tài khoản <span className="font-mono font-bold">{unverifiedGateUser.email}</span> không hợp lệ. Vui lòng sử dụng email do Học viện cấp (<span className="font-mono font-bold">@actvn.edu.vn</span>).
          </div>
        ) : (
          <>
            <p className="text-sm text-slate-600 leading-relaxed mb-4">
              Hệ thống đã gửi đường dẫn kích hoạt tới hộp thư trường:{' '}
              <span className="font-mono font-bold text-slate-900">
                {unverifiedGateUser.email}
              </span>
            </p>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 text-xs text-amber-900 leading-relaxed space-y-1.5">
              <div className="font-bold">Hướng dẫn kích hoạt tài khoản:</div>
              <p>
                1. Mở hộp thư Outlook của Học viện và tìm email xác thực từ hệ thống.
              </p>
              <p>
                2. <strong>Kiểm tra cả mục Junk Email / Thư rác</strong> nếu chưa thấy trong Hộp thư đến (Inbox).
              </p>
              <p>
                3. Sau khi bấm vào đường dẫn kích hoạt trong email, quay lại đây và bấm nút <strong>"Tôi đã xác thực"</strong>.
              </p>
            </div>
          </>
        )}

        {feedbackMsg && (
          <div
            role="status"
            className="mb-4 bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex items-start gap-2.5 text-emerald-900 text-xs"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{feedbackMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 bg-red-50 border border-red-200 rounded-xl p-3.5 flex items-start gap-2.5 text-red-800 text-xs"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="space-y-3">
          {!unverifiedGateUser.isInvalidDomain && (
            <>
              <button
                type="button"
                disabled={checking}
                onClick={handleVerifiedClick}
                className="w-full min-h-[48px] px-4 py-3 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
                <span>
                  {checking ? 'Đang kiểm tra trạng thái xác thực...' : 'Tôi đã xác thực'}
                </span>
              </button>

              <button
                type="button"
                disabled={cooldownSeconds > 0 || resending}
                onClick={handleResendClick}
                className="w-full min-h-[44px] px-4 py-2.5 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-200 disabled:text-white/80 text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>
                  {cooldownSeconds > 0
                    ? `Gửi lại email xác thực (${cooldownSeconds}s)`
                    : resending
                    ? 'Đang gửi lại email...'
                    : 'Gửi lại email xác thực'}
                </span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={logout}
            className="w-full min-h-[40px] px-4 py-2 bg-orange-50 hover:bg-orange-100 text-orange-800 border border-orange-200 font-semibold text-xs rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>
    </div>
  );
};
