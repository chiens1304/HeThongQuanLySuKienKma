import React, { useState } from 'react';
import {
  Calendar,
  FileSpreadsheet,
  LogOut,
  Smartphone,
  UserCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AdminExcelImport } from './AdminExcelImport';
import { AdminManualParticipation } from './AdminManualParticipation';
import { AdminSemestersEvents } from './AdminSemestersEvents';
import { AdminUsersRoles } from './AdminUsersRoles';

type AdminSection = 'events' | 'excel' | 'manual' | 'users';

export const AdminDashboard: React.FC = () => {
  const { currentUser, setViewMode, logout } = useApp();
  const [activeSection, setActiveSection] = useState<AdminSection>('events');
  const [focusedEventId, setFocusedEventId] = useState<string | undefined>(undefined);

  if (!currentUser) return null;

  const navItems: {
    id: AdminSection;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'events',
      label: 'Học kỳ & Sự kiện',
      icon: <Calendar className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'excel',
      label: 'Import Excel',
      icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'manual',
      label: 'Cập nhật thủ công',
      icon: <UserCheck className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'users',
      label: 'Sinh viên & Phân quyền',
      icon: <Users className="w-4 h-4 shrink-0" />,
    },
  ];

  const handleOpenManualForEvent = (eventId: string) => {
    setFocusedEventId(eventId);
    setActiveSection('manual');
  };

  const handleOpenExcelForEvent = (eventId: string) => {
    setFocusedEventId(eventId);
    setActiveSection('excel');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Thanh Sidebar bên trái gồm 4 mục */}
      <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 shrink-0 flex flex-col justify-between">
        <div>
          {/* Brand Header */}
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img
                src="/assets/aistudio/logo_h_c_vi_n_c502f5c5.png"
                alt="Logo Học viện Kỹ thuật Mật mã"
                className="w-10 h-10 object-contain shrink-0"
              />
              <div>
                <div className="text-sm font-bold text-slate-900 tracking-tight">
                  ACTVN Quản trị
                </div>
              </div>
            </div>
          </div>

          {/* 4 Mục điều hướng chính */}
          <nav aria-label="Điều hướng quản trị viên" className="p-3 space-y-1">
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center gap-3 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'text-slate-700 hover:bg-slate-100 font-medium'
                  }`}
                >
                  {item.icon}
                  <div className="min-w-0">
                    <div className="text-xs leading-tight truncate">{item.label}</div>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Thông tin Admin & Chuyển sang xem góc nhìn Sinh viên */}
        <div className="p-4 border-t border-slate-100 space-y-3">
          <button
            type="button"
            onClick={() => setViewMode('student')}
            className="w-full h-10 px-3 bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Smartphone className="w-4 h-4" />
            <span>Xem góc nhìn Sinh viên</span>
          </button>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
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
              className="w-8 h-8 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h1 className="text-base font-bold text-slate-900 truncate">
              {navItems.find((i) => i.id === activeSection)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('student')}
              className="h-9 px-3.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Chuyển nhanh góc nhìn Sinh viên</span>
            </button>
          </div>
        </header>

        {/* Nội dung phân hệ đang chọn */}
        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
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
