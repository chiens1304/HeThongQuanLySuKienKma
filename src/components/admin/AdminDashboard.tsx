import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AdminExcelImport } from './AdminExcelImport';
import { AdminManualParticipation } from './AdminManualParticipation';
import { AdminSemestersEvents } from './AdminSemestersEvents';
import { AdminUsersRoles } from './AdminUsersRoles';

type AdminSection = 'events' | 'excel' | 'manual' | 'users';

const MIN_SIDEBAR_WIDTH = 200;
const MAX_SIDEBAR_WIDTH = 360;
const DEFAULT_SIDEBAR_WIDTH = 256;
const COLLAPSED_RAIL_WIDTH = 76;

export const AdminDashboard: React.FC = () => {
  const { currentUser, logout } = useApp();
  const [activeSection, setActiveSection] = useState<AdminSection>('events');
  const [focusedEventId, setFocusedEventId] = useState<string | undefined>(undefined);

  // Trạng thái thu phóng / kéo ngang menu trên Desktop (thu gọn thành thanh icon hoặc mở rộng kéo ngang)
  const [isDesktopCollapsed, setIsDesktopCollapsed] = useState<boolean>(false);
  const [sidebarWidth, setSidebarWidth] = useState<number>(DEFAULT_SIDEBAR_WIDTH);
  const [isResizing, setIsResizing] = useState<boolean>(false);

  // Trạng thái mở ngăn kéo ngang (Drawer) trên Điện thoại & Tablet (< 1024px)
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState<boolean>(false);
  const touchStartXRef = useRef<number | null>(null);

  const navItems: {
    id: AdminSection;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'events',
      label: 'Học kỳ & Sự kiện',
      icon: <Calendar className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'excel',
      label: 'Import Excel',
      icon: <FileSpreadsheet className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'manual',
      label: 'Cập nhật thủ công',
      icon: <UserCheck className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'users',
      label: 'Sinh viên & Phân quyền',
      icon: <Users className="w-5 h-5 shrink-0" />,
    },
  ];

  // Xử lý kéo ngang (drag-to-resize) thanh menu trên máy tính & tablet
  const startResizing = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  useEffect(() => {
    if (!isResizing) return;

    const handleMove = (clientX: number) => {
      if (clientX < 120) {
        setIsDesktopCollapsed(true);
      } else {
        setIsDesktopCollapsed(false);
        const clamped = Math.max(
          MIN_SIDEBAR_WIDTH,
          Math.min(MAX_SIDEBAR_WIDTH, clientX)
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

  // Hỗ trợ vuốt ngang (swipe) để đóng/mở menu trên điện thoại & tablet
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches[0]) {
      touchStartXRef.current = e.touches[0].clientX;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || !e.changedTouches[0]) return;
    const deltaX = e.changedTouches[0].clientX - touchStartXRef.current;
    // Vuốt từ mép trái sang phải để mở menu
    if (!isMobileDrawerOpen && touchStartXRef.current < 40 && deltaX > 60) {
      setIsMobileDrawerOpen(true);
    }
    // Vuốt sang trái để thu gọn menu
    if (isMobileDrawerOpen && deltaX < -60) {
      setIsMobileDrawerOpen(false);
    }
    touchStartXRef.current = null;
  };

  if (!currentUser) return null;

  const handleOpenManualForEvent = (eventId: string) => {
    setFocusedEventId(eventId);
    setActiveSection('manual');
  };

  const handleOpenExcelForEvent = (eventId: string) => {
    setFocusedEventId(eventId);
    setActiveSection('excel');
  };

  const handleSelectSection = (id: AdminSection) => {
    setActiveSection(id);
    setIsMobileDrawerOpen(false);
  };

  const currentDesktopWidth = isDesktopCollapsed ? COLLAPSED_RAIL_WIDTH : sidebarWidth;

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={`min-h-screen bg-slate-50 flex flex-row relative ${
        isResizing ? 'select-none cursor-col-resize' : ''
      }`}
    >
      {/* Lớp nền mờ khi mở Menu kéo ngang trên Điện thoại & Tablet */}
      {isMobileDrawerOpen && (
        <div
          role="presentation"
          onClick={() => setIsMobileDrawerOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs lg:hidden transition-opacity"
        />
      )}

      {/* Thanh Menu Kéo Ngang / Thu Phóng (Hỗ trợ cả Desktop, Tablet và Điện thoại) */}
      <aside
        style={{ width: `${currentDesktopWidth}px` }}
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen bg-white border-r border-slate-200 shrink-0 flex flex-col justify-between transition-[transform,width] duration-200 ease-out ${
          isMobileDrawerOpen
            ? 'translate-x-0 !w-72 shadow-2xl'
            : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          {/* Brand Header + Nút thu phóng menu */}
          <div
            className={`h-16 px-4 border-b border-slate-100 flex items-center ${
              isDesktopCollapsed && !isMobileDrawerOpen
                ? 'justify-center'
                : 'justify-between'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/assets/aistudio/logo_h_c_vi_n_c502f5c5.png"
                alt="Logo Học viện Kỹ thuật Mật mã"
                className="w-10 h-10 object-contain shrink-0"
              />
              {(!isDesktopCollapsed || isMobileDrawerOpen) && (
                <div className="text-sm font-bold text-slate-900 tracking-tight truncate">
                  ACTVN Quản trị
                </div>
              )}
            </div>

            {/* Nút đóng nhanh trên Mobile / Tablet */}
            <button
              type="button"
              onClick={() => setIsMobileDrawerOpen(false)}
              aria-label="Đóng menu"
              className="lg:hidden w-9 h-9 rounded-xl text-white bg-orange-500 hover:bg-orange-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Nút thu gọn trên Desktop */}
            {!isDesktopCollapsed && (
              <button
                type="button"
                onClick={() => setIsDesktopCollapsed(true)}
                title="Thu gọn menu sang ngang"
                aria-label="Thu gọn menu sang ngang"
                className="hidden lg:flex w-8 h-8 rounded-lg text-white bg-orange-500 hover:bg-orange-600 items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Nút mở rộng khi đang ở chế độ thu gọn trên Desktop */}
          {isDesktopCollapsed && !isMobileDrawerOpen && (
            <div className="hidden lg:flex justify-center pt-3 px-2">
              <button
                type="button"
                onClick={() => setIsDesktopCollapsed(false)}
                title="Mở rộng menu sang ngang"
                aria-label="Mở rộng menu sang ngang"
                className="w-10 h-9 rounded-xl text-white bg-orange-500 hover:bg-orange-600 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* 4 Mục điều hướng chính */}
          <nav aria-label="Điều hướng quản trị viên" className="p-3 space-y-1.5">
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              const isCompact = isDesktopCollapsed && !isMobileDrawerOpen;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => handleSelectSection(item.id)}
                  className={`w-full rounded-xl flex items-center transition-colors cursor-pointer ${
                    isCompact
                      ? 'justify-center p-3'
                      : 'text-left px-3.5 py-2.5 gap-3'
                  } ${
                    isActive
                      ? 'bg-red-600 text-white font-semibold'
                      : 'text-slate-700 hover:bg-orange-50 hover:text-orange-700 font-medium'
                  }`}
                >
                  {item.icon}
                  {!isCompact && (
                    <div className="min-w-0">
                      <div className="text-xs leading-tight truncate">{item.label}</div>
                    </div>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Thông tin Admin & Đăng xuất */}
        <div className="p-3.5 border-t border-slate-100">
          {isDesktopCollapsed && !isMobileDrawerOpen ? (
            <div className="flex flex-col items-center gap-2">
              <div
                title={`${currentUser.fullName} (${currentUser.studentCode})`}
                className="w-9 h-9 rounded-xl bg-red-600 text-white font-bold text-xs flex items-center justify-center"
              >
                {currentUser.fullName.charAt(0).toUpperCase()}
              </div>
              <button
                type="button"
                onClick={logout}
                title="Đăng xuất"
                aria-label="Đăng xuất khỏi hệ thống"
                className="w-9 h-9 rounded-xl text-white bg-orange-500 hover:bg-orange-600 flex items-center justify-center transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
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
          )}
        </div>

        {/* Thanh nắm kéo ngang (Resize Handle) ở cạnh phải menu để kéo thu phóng trực tiếp bằng chuột hoặc cảm ứng */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Kéo ngang để thu phóng độ rộng menu"
          title="Kéo ngang để thu phóng độ rộng menu"
          onMouseDown={startResizing}
          onTouchStart={startResizing}
          className="hidden lg:block absolute top-0 -right-1.5 w-3 h-full cursor-col-resize group z-50"
        >
          <div
            className={`w-0.5 h-full mx-auto transition-colors ${
              isResizing ? 'bg-red-600' : 'bg-transparent group-hover:bg-orange-400'
            }`}
          />
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {/* Nút mở menu kéo ngang trên Điện thoại & Tablet */}
            <button
              type="button"
              onClick={() => setIsMobileDrawerOpen((prev) => !prev)}
              aria-label="Mở menu điều hướng"
              className="lg:hidden h-10 px-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
              <span>Menu</span>
            </button>

            {/* Nút đóng/mở thu phóng nhanh menu trên Desktop */}
            <button
              type="button"
              onClick={() => setIsDesktopCollapsed((prev) => !prev)}
              title={isDesktopCollapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
              aria-label={isDesktopCollapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
              className="hidden lg:inline-flex h-9 w-9 rounded-xl bg-orange-500 hover:bg-orange-600 text-white items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {isDesktopCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>

            <h1 className="text-base font-bold text-slate-900 truncate">
              {navItems.find((i) => i.id === activeSection)?.label}
            </h1>
          </div>
        </header>

        {/* Nội dung phân hệ đang chọn */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeSection === 'events' && (
            <AdminSemestersEvents
              onOpenManualParticipation={handleOpenManualForEvent}
              onOpenExcelImport={handleOpenExcelForEvent}
            />
          )}
          {activeSection === 'excel' && (
            <AdminExcelImport preselectedEventId={focusedEventId} />
          )}
          {activeSection === 'manual' && (
            <AdminManualParticipation preselectedEventId={focusedEventId} />
          )}
          {activeSection === 'users' && <AdminUsersRoles />}
        </main>
      </div>
    </div>
  );
};
