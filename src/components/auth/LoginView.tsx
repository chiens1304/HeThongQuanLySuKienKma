import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Mail,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { validateAndExtractActvnEmail } from '../../utils/logic';

type AuthScreenMode = 'login' | 'register' | 'forgot';

export const LoginView: React.FC = () => {
  const {
    loginWithEmailPassword,
    registerWithEmailPassword,
    sendPasswordResetLink,
    authError,
    clearAuthError,
  } = useApp();

  const [mode, setMode] = useState<AuthScreenMode>('login');

  // Form states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [className, setClassName] = useState('');

  // Password visibility toggles
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Local validation / feedback states
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetSuccessEmail, setResetSuccessEmail] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const switchMode = (nextMode: AuthScreenMode) => {
    clearAuthError();
    setLocalError(null);
    setResetSuccessEmail(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
    setMode(nextMode);
  };

  // 1. Xử lý Đăng nhập
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setLocalError(null);

    const check = validateAndExtractActvnEmail(email);
    if (!check.isValid) {
      setLocalError(
        check.errorMessage || 'Vui lòng sử dụng email do Học viện cấp (@actvn.edu.vn)'
      );
      return;
    }

    if (!password) {
      setLocalError('Vui lòng nhập mật khẩu.');
      return;
    }

    setSubmitting(true);
    try {
      await loginWithEmailPassword(email, password);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Không thể đăng nhập.');
    } finally {
      setSubmitting(false);
    }
  };

  // 2. Xử lý Đăng ký tài khoản mới
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setLocalError(null);

    const check = validateAndExtractActvnEmail(email);
    if (!check.isValid) {
      setLocalError(
        check.errorMessage || 'Vui lòng sử dụng email do Học viện cấp (@actvn.edu.vn)'
      );
      return;
    }

    if (password.length < 6) {
      setLocalError('Mật khẩu phải có tối thiểu 6 ký tự.');
      return;
    }

    if (password !== confirmPassword) {
      setLocalError('Xác nhận mật khẩu không khớp với mật khẩu đã nhập.');
      return;
    }

    if (fullName.trim().length < 2) {
      setLocalError('Vui lòng nhập đầy đủ Họ và tên sinh viên.');
      return;
    }

    if (className.trim().length < 2) {
      setLocalError('Vui lòng nhập Lớp niên chế (ví dụ: CT7A, AT19B).');
      return;
    }

    setSubmitting(true);
    try {
      await registerWithEmailPassword({
        email,
        password,
        fullName,
        className,
      });
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Không thể đăng ký tài khoản.');
    } finally {
      setSubmitting(false);
    }
  };

  // 3. Xử lý Quên mật khẩu
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setLocalError(null);
    setResetSuccessEmail(null);

    const check = validateAndExtractActvnEmail(email);
    if (!check.isValid || !check.normalizedEmail) {
      setLocalError(
        check.errorMessage || 'Vui lòng sử dụng email do Học viện cấp (@actvn.edu.vn)'
      );
      return;
    }

    setSubmitting(true);
    try {
      await sendPasswordResetLink(check.normalizedEmail);
      setResetSuccessEmail(check.normalizedEmail);
    } catch (err: unknown) {
      setLocalError(
        err instanceof Error ? err.message : 'Không thể gửi email đặt lại mật khẩu.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen bg-[#FAF7F5] flex flex-col justify-between p-4 sm:p-8 text-[#1C1917]">
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between py-2">
        <div className="flex items-center gap-3">
          <img
            src="/assets/aistudio/logo_h_c_vi_n_c502f5c5.png"
            alt="Logo Học viện Kỹ thuật Mật mã"
            className="w-11 h-11 object-contain shrink-0"
          />
          <div>
            <div className="text-sm font-bold text-[#1C1917] tracking-tight">
              Học viện Kỹ thuật Mật mã
            </div>
            <div className="text-xs text-[#78716C]">
              Hệ thống Quản lý Sự kiện & Điểm rèn luyện
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-md w-full mx-auto my-auto py-6">
        <div className="bg-[#FFFFFF] border border-[#EFE6E0] rounded-2xl p-6 sm:p-8 shadow-xs">
          {/* MÀN HÌNH 1: ĐĂNG NHẬP */}
          {mode === 'login' && (
            <>
              <div className="flex justify-center mb-4">
                <img
                  src="/assets/aistudio/logo_h_c_vi_n_c502f5c5.png"
                  alt="Logo Học viện Kỹ thuật Mật mã"
                  className="w-16 h-16 object-contain"
                />
              </div>

              <h1 className="text-2xl font-bold text-[#1C1917] tracking-tight text-center mb-6">
                Đăng nhập hệ thống
              </h1>

              {displayedError && (
                <div
                  role="alert"
                  className="mb-5 bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3.5 flex items-start gap-2.5 text-[#DC2626]"
                >
                  <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <div className="text-xs leading-relaxed font-medium">{displayedError}</div>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-xs font-semibold text-[#1C1917] mb-1.5"
                  >
                    Email trường (@actvn.edu.vn)
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setLocalError(null);
                    }}
                    placeholder="ct110159@actvn.edu.vn"
                    className="w-full h-11 px-3.5 text-sm font-mono bg-[#FFFFFF] border border-[#E7E5E4] text-[#1C1917] rounded-xl focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-semibold text-[#1C1917]"
                    >
                      Mật khẩu
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-semibold text-[#9A3412] hover:text-[#DC2626] hover:underline cursor-pointer"
                    >
                      Quên mật khẩu?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setLocalError(null);
                      }}
                      placeholder="Nhập mật khẩu của bạn"
                      className="w-full h-11 pl-3.5 pr-11 text-sm bg-[#FFFFFF] border border-[#E7E5E4] text-[#1C1917] rounded-xl focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="min-h-[44px] min-w-[44px] absolute right-0 top-0 flex items-center justify-center text-[#78716C] hover:text-[#1C1917] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 py-3 bg-[#DC2626] hover:bg-[#B91C1C] disabled:bg-[#F5F5F4] disabled:text-[#A8A29E] disabled:border disabled:border-[#E7E5E4] text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}</span>
                </button>
              </form>

              <div className="mt-4 pt-4 border-t border-[#EFE6E0]">
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="w-full min-h-[44px] px-4 py-2.5 bg-[#FFF7ED] hover:bg-[#FFEDD5] text-[#9A3412] border border-[#FED7AA] font-semibold text-xs rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Đăng ký tài khoản mới</span>
                </button>
              </div>

              <div className="mt-5 pt-4 border-t border-[#EFE6E0] text-xs text-[#78716C] leading-relaxed">
                <p>
                  Nếu đăng ký báo email đã tồn tại nhưng bạn chưa từng tạo, hãy bấm{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="font-semibold text-[#9A3412] underline hover:text-[#DC2626] cursor-pointer"
                  >
                    Quên mật khẩu
                  </button>{' '}
                  để lấy lại tài khoản qua hộp thư trường.
                </p>
              </div>
            </>
          )}

          {/* MÀN HÌNH 2: ĐĂNG KÝ TÀI KHOẢN MỚI */}
          {mode === 'register' && (
            <>
              <div className="flex items-center justify-between mb-4">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#9A3412] bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#FED7AA] rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Quay lại đăng nhập</span>
                </button>
              </div>

              <h1 className="text-xl font-bold text-[#1C1917] tracking-tight mb-5">
                Đăng ký tài khoản sinh viên
              </h1>

              {displayedError && (
                <div
                  role="alert"
                  className="mb-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3.5 flex items-start gap-2.5 text-[#DC2626]"
                >
                  <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <div className="text-xs leading-relaxed font-medium">{displayedError}</div>
                </div>
              )}

              <form onSubmit={handleRegisterSubmit} noValidate className="space-y-3.5">
                <div>
                  <label
                    htmlFor="reg-email"
                    className="block text-xs font-semibold text-[#1C1917] mb-1"
                  >
                    Email trường (@actvn.edu.vn) <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setLocalError(null);
                    }}
                    placeholder="ct110159@actvn.edu.vn"
                    className="w-full h-11 px-3.5 text-sm font-mono bg-[#FFFFFF] border border-[#E7E5E4] text-[#1C1917] rounded-xl focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="reg-fullname"
                      className="block text-xs font-semibold text-[#1C1917] mb-1"
                    >
                      Họ và tên <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      id="reg-fullname"
                      type="text"
                      maxLength={120}
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        setLocalError(null);
                      }}
                      placeholder="Nguyễn Văn An"
                      className="w-full h-11 px-3.5 text-sm bg-[#FFFFFF] border border-[#E7E5E4] text-[#1C1917] rounded-xl focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reg-classname"
                      className="block text-xs font-semibold text-[#1C1917] mb-1"
                    >
                      Lớp <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      id="reg-classname"
                      type="text"
                      maxLength={50}
                      value={className}
                      onChange={(e) => {
                        setClassName(e.target.value.toUpperCase());
                        setLocalError(null);
                      }}
                      placeholder="CT7A, AT19B..."
                      className="w-full h-11 px-3.5 text-sm font-mono uppercase bg-[#FFFFFF] border border-[#E7E5E4] text-[#1C1917] rounded-xl focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-password"
                    className="block text-xs font-semibold text-[#1C1917] mb-1"
                  >
                    Mật khẩu (tối thiểu 6 ký tự) <span className="text-[#DC2626]">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setLocalError(null);
                      }}
                      placeholder="Tối thiểu 6 ký tự"
                      className="w-full h-11 pl-3.5 pr-11 text-sm bg-[#FFFFFF] border border-[#E7E5E4] text-[#1C1917] rounded-xl focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="min-h-[44px] min-w-[44px] absolute right-0 top-0 flex items-center justify-center text-[#78716C] hover:text-[#1C1917] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-confirm-password"
                    className="block text-xs font-semibold text-[#1C1917] mb-1"
                  >
                    Xác nhận mật khẩu <span className="text-[#DC2626]">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="reg-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setLocalError(null);
                      }}
                      placeholder="Nhập lại mật khẩu"
                      className="w-full h-11 pl-3.5 pr-11 text-sm bg-[#FFFFFF] border border-[#E7E5E4] text-[#1C1917] rounded-xl focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={
                        showConfirmPassword ? 'Ẩn xác nhận mật khẩu' : 'Hiện xác nhận mật khẩu'
                      }
                      className="min-h-[44px] min-w-[44px] absolute right-0 top-0 flex items-center justify-center text-[#78716C] hover:text-[#1C1917] cursor-pointer"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 py-3 bg-[#DC2626] hover:bg-[#B91C1C] disabled:bg-[#F5F5F4] disabled:text-[#A8A29E] disabled:border disabled:border-[#E7E5E4] text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer mt-2"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>
                    {submitting ? 'Đang tạo tài khoản & gửi email...' : 'Đăng ký & Nhận link xác thực'}
                  </span>
                </button>
              </form>
            </>
          )}

          {/* MÀN HÌNH 4: QUÊN MẬT KHẨU */}
          {mode === 'forgot' && (
            <>
              <div className="flex items-center justify-between mb-4">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#9A3412] bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#FED7AA] rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Quay lại đăng nhập</span>
                </button>
              </div>

              <div className="w-12 h-12 rounded-2xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center mb-4">
                <KeyRound className="w-6 h-6" />
              </div>

              <h1 className="text-xl font-bold text-[#1C1917] tracking-tight mb-5">
                Khôi phục mật khẩu
              </h1>

              {displayedError && (
                <div
                  role="alert"
                  className="mb-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3.5 flex items-start gap-2.5 text-[#DC2626]"
                >
                  <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <div className="text-xs leading-relaxed font-medium">{displayedError}</div>
                </div>
              )}

              {resetSuccessEmail && (
                <div
                  role="status"
                  className="mb-5 bg-[#DCFCE7] border border-[#BBF7D0] rounded-xl p-4 space-y-1.5 text-[#15803D] text-xs"
                >
                  <div className="flex items-center gap-2 font-bold">
                    <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span>Đã gửi đường dẫn đặt lại mật khẩu!</span>
                  </div>
                  <p className="leading-relaxed">
                    Hệ thống đã gửi email khôi phục tới{' '}
                    <span className="font-mono font-semibold">{resetSuccessEmail}</span>. Vui lòng mở hộp thư trường và{' '}
                    <strong>kiểm tra cả mục Junk Email / Thư rác</strong> để đặt lại mật khẩu mới.
                  </p>
                </div>
              )}

              <form onSubmit={handleForgotSubmit} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="forgot-email"
                    className="block text-xs font-semibold text-[#1C1917] mb-1.5"
                  >
                    Email trường (@actvn.edu.vn)
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setLocalError(null);
                    }}
                    placeholder="ct110159@actvn.edu.vn"
                    className="w-full h-11 px-3.5 text-sm font-mono bg-[#FFFFFF] border border-[#E7E5E4] text-[#1C1917] rounded-xl focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 py-3 bg-[#DC2626] hover:bg-[#B91C1C] disabled:bg-[#F5F5F4] disabled:text-[#A8A29E] disabled:border disabled:border-[#E7E5E4] text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Mail className="w-4 h-4" />
                  <span>
                    {submitting ? 'Đang gửi email...' : 'Gửi đường dẫn đặt lại mật khẩu'}
                  </span>
                </button>
              </form>
            </>
          )}
        </div>
      </main>

      <footer className="max-w-6xl w-full mx-auto text-center py-4 text-xs text-[#78716C]">
        Học viện Kỹ thuật Mật mã (ACTVN) · Hệ thống Quản lý Sự kiện & Điểm rèn luyện Sinh viên
      </footer>
    </div>
  );
};
