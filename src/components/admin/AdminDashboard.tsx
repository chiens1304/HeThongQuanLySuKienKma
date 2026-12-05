import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Calendar, Eye, LogOut, Menu, Users, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AdminSemestersEvents } from './AdminSemestersEvents';
import { AdminUsersRoles } from './AdminUsersRoles';

type AdminSection = 'events' | 'users';

const MIN_SIDEBAR_WIDTH = 240;
const MAX_SIDEBAR_WIDTH = 420;
const DEFAULT_SIDEBAR_WIDTH = 288;

export const AdminDashboard: React.FC = () => {
  const { currentUser, setViewMode, logout } = useApp();
  const [activeSection, setActiveSection] = useState<AdminSection>('events');

  // Trạng thái đóng/mở menu kéo ngang thống nhất cho cả Laptop/PC, Tablet và Điện thoại
  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
  const [sidebarWidth, setSidebarWidth] = useState<number>(DEFAULT_SIDEBAR_WIDTH);
  const [isResizing, setIsResizing] = useState<boolean>(false);
  const touchStartXRef = useRef<number | null>(null);

  // PHẦN 2.1: Đổi tên "Học kỳ & Sự kiện" thành "Quản trị sự kiện" và gỡ bỏ hoàn toàn "Import Excel" & "Cập nhật thủ công" khỏi thanh menu bên trái
  const navItems: {
    id: AdminSection;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'events',
      label: 'Quản trị sự kiện',
      icon: <Calendar className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'users',
      label: 'Sinh viên & Phân quyền',
      icon: <Users className="w-5 h-5 shrink-0" />,
    },
  ];

  // Xử lý kéo ngang (drag-to-resize) cạnh phải của menu trên cả máy tính, tablet và điện thoại
  const startResizing = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  useEffect(() => {
    if (!isResizing) return;

    const handleMove = (clientX: number) => {
      if (clientX < 140) {
        setIsMenuOpen(false);
        setIsResizing(false);
      } else {
        const maxAllowed = Math.min(MAX_SIDEBAR_WIDTH, window.innerWidth - 32);
        const clamped = Math.max(
          MIN_SIDEBAR_WIDTH,
          Math.min(maxAllowed, clientX)
        );
        setSidebarWidth(clamped);
      }
    };

    const onMouseMove = (e: MouseEvent) => handleMove(e.clientX);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) handleMove(e.touches[0].clientX);
    };
    const onStop = () => setIsResizing(false);

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onStop);
    window.addEventListener('touchmove', onTouchMove);
    window.addEventListener('touchend', onStop);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onStop);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onStop);
    };
  }, [isResizing]);

  // Hỗ trợ vuốt ngang (swipe) để đóng/mở menu
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches[0]) {
      touchStartXRef.current = e.touches[0].clientX;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || !e.changedTouches[0]) return;
    const deltaX = e.changedTouches[0].clientX - touchStartXRef.current;
    if (!isMenuOpen && touchStartXRef.current < 40 && deltaX > 60) {
      setIsMenuOpen(true);
    }
    if (isMenuOpen && deltaX < -60) {
      setIsMenuOpen(false);
    }
    touchStartXRef.current = null;
  };

  if (!currentUser) return null;

  const handleSelectSection = (id: AdminSection) => {
    setActiveSection(id);
    setIsMenuOpen(false);
  };

  const handleSwitchToUserScreen = () => {
    setIsMenuOpen(false);
    setViewMode('student');
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={`min-h-screen bg-slate-50 flex flex-col relative ${
        isResizing ? 'select-none cursor-col-resize' : ''
      }`}
    >
      {/* Lớp nền mờ khi mở Menu kéo ngang trên mọi thiết bị */}
      {isMenuOpen && (
        <div
          role="presentation"
          onClick={() => setIsMenuOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs transition-opacity"
        />
      )}

      {/* Thanh Menu Kéo Ngang (Thống nhất trên Laptop/PC, Tablet và Điện thoại) */}
      <aside
        style={{ width: `${sidebarWidth}px`, maxWidth: '88vw' }}
        className={`fixed top-0 left-0 z-50 h-screen bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 ease-out ${
          isMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        <div>
          {/* Header trong Menu */}
          <div className="h-16 px-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/assets/aistudio/logo_h_c_vi_n_c502f5c5.png"
                alt="Logo Học viện Kỹ thuật Mật mã"
                className="w-10 h-10 object-contain shrink-0"
              />
              <div className="text-sm font-bold text-slate-900 tracking-tight truncate">
                ACTVN Quản trị
              </div>
            </div>

            {/* Nút đóng menu */}
            <button
              type="button"
              onClick={() => setIsMenuOpen(false)}
              title="Thu gọn menu"
              aria-label="Đóng menu"
              className="w-9 h-9 rounded-xl text-white bg-orange-500 hover:bg-orange-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Các mục điều hướng chính + Nút Màn hình người dùng màu cam */}
          <nav aria-label="Điều hướng quản trị viên" className="p-3 space-y-1.5">
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSection(item.id)}
                  className={`w-full rounded-xl text-left px-3.5 py-2.5 flex items-center gap-3 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-red-600 text-white font-semibold'
                      : 'text-slate-700 hover:bg-orange-50 hover:text-orange-700 font-medium'
                  }`}
                >
                  {item.icon}
                  <div className="min-w-0">
                    <div className="text-xs leading-tight truncate">{item.label}</div>
                  </div>
                </button>
              );
            })}

            {/* Nút chức năng "Màn hình người dùng" màu cam nằm trong mục menu */}
            <div className="pt-2 mt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleSwitchToUserScreen}
                className="w-full rounded-xl text-left px-3.5 py-2.5 flex items-center gap-3 bg-orange-500 hover:bg-orange-600 text-white font-semibold transition-colors cursor-pointer shadow-xs"
              >
                <Eye className="w-5 h-5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs leading-tight truncate">
                    Màn hình người dùng
                  </div>
                </div>
              </button>
            </div>
          </nav>
        </div>

        {/* Thông tin Admin & Đăng xuất */}
        <div className="p-3.5 border-t border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 truncate">
                {currentUser.fullName}
              </div>
              <div className="text-[11px] font-mono text-slate-500 truncate">
                {currentUser.studentCode} · Admin
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Đăng xuất"
              aria-label="Đăng xuất khỏi hệ thống"
              className="w-9 h-9 rounded-xl text-white bg-orange-500 hover:bg-orange-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Thanh nắm kéo ngang (Resize Handle) ở cạnh phải menu để kéo thu phóng độ rộng */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Kéo ngang để thu phóng độ rộng menu"
          title="Kéo ngang để thu phóng độ rộng menu"
          onMouseDown={startResizing}
          onTouchStart={startResizing}
          className="absolute top-0 -right-1.5 w-3 h-full cursor-col-resize group z-50"
        >
          <div
            className={`w-1 h-full mx-auto transition-colors ${
              isResizing ? 'bg-red-600' : 'bg-transparent group-hover:bg-orange-400'
            }`}
          />
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header: 1 nút mở Menu duy nhất (3 dấu gạch ngang) giống nhau trên cả Laptop/PC, Tablet và Mobile */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsMenuOpen(true)}
              title="Mở menu điều hướng"
              aria-label="Mở menu điều hướng"
              className="w-10 h-10 rounded-xl bg-orange-500 hover:bg-orange-600 text-white inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 shadow-xs"
            >
              <Menu className="w-5 h-5" />
            </button>

            <img
              src="/assets/aistudio/logo_h_c_vi_n_c502f5c5.png"
              alt="Logo Học viện Kỹ thuật Mật mã"
              className="w-8 h-8 object-contain shrink-0"
            />

            <h1 className="text-base font-bold text-slate-900 truncate">
              {navItems.find((i) => i.id === activeSection)?.label}
            </h1>
          </div>
        </header>

        {/* Nội dung phân hệ đang chọn */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeSection === 'events' && <AdminSemestersEvents />}
          {activeSection === 'users' && <AdminUsersRoles />}
        </main>
      </div>
    </div>
  );
};
