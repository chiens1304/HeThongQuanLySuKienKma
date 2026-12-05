/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { EmailVerificationGateView } from './components/auth/EmailVerificationGateView';
import { LoginView } from './components/auth/LoginView';
import { OnboardingView } from './components/auth/OnboardingView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StudentPortal } from './components/student/StudentPortal';
import { AppProvider, useApp } from './context/AppContext';

const AppRouter: React.FC = () => {
  const {
    authReady,
    currentUser,
    unverifiedGateUser,
    onboardingPending,
    viewMode,
  } = useApp();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-xs mx-auto">
            KMA
          </div>
          <p className="text-xs font-medium text-slate-500">
            Đang kết nối hệ thống ACTVN...
          </p>
        </div>
      </div>
    );
  }

  // Chặn mọi tài khoản đã đăng nhập nhưng emailVerified === false (hoặc sai đuôi @actvn.edu.vn) tại Màn hình Chờ xác thực email
  if (unverifiedGateUser) {
    return <EmailVerificationGateView />;
  }

  // Nếu sinh viên đã xác thực email nhưng chưa có hồ sơ trong users/{studentCode} và không còn dữ liệu tạm trong localStorage
  if (onboardingPending) {
    return <OnboardingView />;
  }

  // Chưa đăng nhập -> Hiển thị màn hình Đăng nhập / Đăng ký / Quên mật khẩu
  if (!currentUser) {
    return <LoginView />;
  }

  // Nếu là Admin và đang chọn chế độ quản trị -> Desktop Dashboard
  if (currentUser.role === 'admin' && viewMode === 'admin') {
    return <AdminDashboard />;
  }

  // Mặc định cho Sinh viên (hoặc khi Admin bấm xem thử góc nhìn Sinh viên) -> Mobile-First Portal
  return <StudentPortal />;
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppRouter />
      </AppProvider>
    </ErrorBoundary>
  );
}
