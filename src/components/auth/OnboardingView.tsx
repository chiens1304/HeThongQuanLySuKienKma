import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, LogOut, UserCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const OnboardingView: React.FC = () => {
  const { onboardingPending, completeFirstTimeProfile, logout } = useApp();
  const [fullName, setFullName] = useState(onboardingPending?.suggestedFullName || '');
  const [className, setClassName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!onboardingPending) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = fullName.trim();
    const trimmedClass = className.trim().toUpperCase();

    if (trimmedName.length < 2) {
      setError('Vui lòng nhập đầy đủ Họ và tên sinh viên (tối thiểu 2 ký tự).');
      return;
    }
    if (trimmedClass.length < 2) {
      setError('Vui lòng nhập Mã lớp quản lý sinh viên (ví dụ: CT7A, AT19B).');
      return;
    }

    setSaving(true);
    try {
      await completeFirstTimeProfile(trimmedName, trimmedClass);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không thể lưu hồ sơ. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center p-4 sm:p-6">
      <div className="max-w-md w-full mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center mb-5">
          <UserCheck className="w-6 h-6" />
        </div>

        <h1 className="text-xl font-bold text-slate-900 tracking-tight mb-2">
          Hoàn tất hồ sơ sinh viên lần đầu
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          Vui lòng xác nhận Họ và tên cùng Lớp niên chế để kích hoạt tài khoản tra cứu điểm rèn luyện.
        </p>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-6 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Mã sinh viên:</span>
            <span className="font-mono font-bold text-slate-900">{onboardingPending.studentCode}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Email học viện:</span>
            <span className="font-mono text-slate-700">{onboardingPending.email}</span>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 bg-red-50 border border-red-200 rounded-xl p-3.5 flex items-start gap-2.5 text-red-800 text-xs"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="onboarding-fullname"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Họ và tên sinh viên <span className="text-red-600">*</span>
            </label>
            <input
              id="onboarding-fullname"
              type="text"
              required
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ví dụ: Nguyễn Văn An"
              className="w-full h-11 px-3.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-transparent"
            />
          </div>

          <div>
            <label
              htmlFor="onboarding-classname"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Lớp niên chế <span className="text-red-600">*</span>
            </label>
            <input
              id="onboarding-classname"
              type="text"
              required
              maxLength={50}
              value={className}
              onChange={(e) => setClassName(e.target.value.toUpperCase())}
              placeholder="Ví dụ: CT7A, AT19B, DT6A"
              className="w-full h-11 px-3.5 text-sm font-mono uppercase bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-transparent"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer mt-2"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{saving ? 'Đang lưu hồ sơ...' : 'Hoàn tất & Vào hệ thống'}</span>
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-slate-100 flex justify-center">
          <button
            type="button"
            onClick={logout}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 flex items-center gap-1.5 py-2 px-3 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>
    </div>
  );
};
