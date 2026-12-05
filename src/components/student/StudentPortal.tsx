import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LayoutDashboard,
  LogOut,
  QrCode,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { EventDoc, EventStatus, ParticipationDoc } from '../../types/models';
import {
  calculateApprovedPointsForSemester,
  formatDateVN,
  toDateObject,
} from '../../utils/logic';

type StudentTab = 'events' | 'points' | 'profile';
type EventFilterStatus = 'all' | 'upcoming' | 'ended';

const EVENT_STATUS_LABELS: Record<EventStatus, { text: string; colorClass: string }> = {
  upcoming: { text: 'Sắp diễn ra', colorClass: 'text-blue-700' },
  ongoing: { text: 'Đang diễn ra', colorClass: 'text-emerald-700' },
  reviewing: { text: 'Đang đối soát', colorClass: 'text-amber-700' },
  finalized: { text: 'Đã kết thúc', colorClass: 'text-slate-600' },
};

export const StudentPortal: React.FC = () => {
  const {
    currentUser,
    semesters,
    selectedSemesterId,
    setSelectedSemesterId,
    events,
    participations,
    setViewMode,
    changePasswordOnWeb,
    logout,
  } = useApp();

  const [activeTab, setActiveTab] = useState<StudentTab>('events');
  const [statusFilter, setStatusFilter] = useState<EventFilterStatus>('all');
  const [selectedEvent, setSelectedEvent] = useState<EventDoc | null>(null);

  // State đổi mật khẩu trực tiếp trên web
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmNewPw, setShowConfirmNewPw] = useState(false);
  const [pwChanging, setPwChanging] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  if (!currentUser) return null;

  const eventsById = useMemo(() => {
    const map: Record<string, EventDoc> = {};
    events.forEach((e) => {
      map[e.id] = e;
    });
    return map;
  }, [events]);

  const myParticipations = useMemo(
    () => participations.filter((p) => p.studentCode === currentUser.studentCode),
    [participations, currentUser.studentCode]
  );

  const myParticipationByEventId = useMemo(() => {
    const map: Record<string, ParticipationDoc> = {};
    myParticipations.forEach((p) => {
      map[p.eventId] = p;
    });
    return map;
  }, [myParticipations]);

  const filteredEvents = useMemo(() => {
    return events
      .filter((e) => !selectedSemesterId || e.semesterId === selectedSemesterId)
      .filter((e) => {
        if (statusFilter === 'all') return true;
        if (statusFilter === 'upcoming') {
          return e.status === 'upcoming' || e.status === 'ongoing';
        }
        return e.status === 'reviewing' || e.status === 'finalized';
      })
      .sort((a, b) => {
        const da = toDateObject(a.eventDate)?.getTime() || 0;
        const db = toDateObject(b.eventDate)?.getTime() || 0;
        return db - da;
      });
  }, [events, selectedSemesterId, statusFilter]);

  const totalApprovedPoints = useMemo(
    () =>
      calculateApprovedPointsForSemester(
        myParticipations,
        eventsById,
        selectedSemesterId
      ),
    [myParticipations, eventsById, selectedSemesterId]
  );

  const completedHistory = useMemo(() => {
    return myParticipations
      .filter((p) => p.semesterId === selectedSemesterId && p.status === 'approved')
      .map((p) => ({
        participation: p,
        event: eventsById[p.eventId],
      }))
      .filter((item) => Boolean(item.event))
      .sort((a, b) => {
        const da = toDateObject(a.event.eventDate)?.getTime() || 0;
        const db = toDateObject(b.event.eventDate)?.getTime() || 0;
        return db - da;
      });
  }, [myParticipations, eventsById, selectedSemesterId]);

  const currentSemesterName =
    semesters.find((s) => s.id === selectedSemesterId)?.name || 'Học kỳ hiện tại';

  const renderPersonalParticipationState = (evt: EventDoc) => {
    const myPart = myParticipationByEventId[evt.id];
    const isEnded = evt.status === 'finalized' || evt.status === 'reviewing';

    if (myPart?.status === 'approved') {
      return {
        label: `Đã tham gia · +${evt.points} điểm`,
        toneClass: 'text-emerald-700 font-semibold',
        icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />,
      };
    }

    if (myPart?.status === 'pending_review' || myPart?.status === 'registered') {
      return {
        label: 'Đang chờ duyệt',
        toneClass: 'text-amber-700 font-semibold',
        icon: <Clock className="w-4 h-4 text-amber-600 shrink-0" />,
      };
    }

    if (isEnded) {
      return {
        label: 'Không tham gia',
        toneClass: 'text-slate-500 font-medium',
        icon: <XCircle className="w-4 h-4 text-slate-400 shrink-0" />,
      };
    }

    return {
      label: 'Chưa diễn ra',
      toneClass: 'text-blue-700 font-medium',
      icon: <Calendar className="w-4 h-4 text-blue-600 shrink-0" />,
    };
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (!currentPassword) {
      setPwError('Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    if (newPassword.length < 6) {
      setPwError('Mật khẩu mới phải có tối thiểu 6 ký tự.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwError('Xác nhận mật khẩu mới không khớp.');
      return;
    }

    setPwChanging(true);
    try {
      await changePasswordOnWeb(currentPassword, newPassword);
      setPwSuccess('Đổi mật khẩu thành công!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err: unknown) {
      setPwError(err instanceof Error ? err.message : 'Không thể đổi mật khẩu.');
    } finally {
      setPwChanging(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-24 flex flex-col">
      {/* Sticky Top App Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-xs shrink-0">
            KMA
          </div>
          <div className="truncate">
            <span className="text-sm font-bold text-slate-900 tracking-tight">
              Cổng Sinh viên ACTVN
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {currentUser.role === 'admin' && (
            <button
              type="button"
              onClick={() => setViewMode('admin')}
              className="min-h-[36px] px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Quay lại Admin</span>
            </button>
          )}
          <span className="font-mono text-xs font-semibold text-slate-700 hidden sm:inline">
            {currentUser.studentCode}
          </span>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-3xl w-full mx-auto px-4 pt-4 flex-1">
        {/* TAB 1: SỰ KIỆN */}
        {activeTab === 'events' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div>
                <label
                  htmlFor="student-semester-select"
                  className="block text-xs font-semibold text-slate-600 mb-1.5"
                >
                  Học kỳ
                </label>
                <select
                  id="student-semester-select"
                  value={selectedSemesterId}
                  onChange={(e) => setSelectedSemesterId(e.target.value)}
                  className="w-full h-11 px-3 text-sm font-medium bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} {s.isCurrent ? '(Học kỳ hiện tại)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div
                role="group"
                aria-label="Bộ lọc trạng thái sự kiện"
                className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl"
              >
                {(
                  [
                    { id: 'all', label: 'Tất cả' },
                    { id: 'upcoming', label: 'Sắp diễn ra' },
                    { id: 'ended', label: 'Đã kết thúc' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      statusFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredEvents.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
                <Calendar className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-800">
                  Không có sự kiện nào phù hợp
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Hãy thử chuyển sang bộ lọc trạng thái hoặc học kỳ khác.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredEvents.map((evt) => {
                  const statusMeta = EVENT_STATUS_LABELS[evt.status];
                  const personalState = renderPersonalParticipationState(evt);

                  return (
                    <button
                      key={evt.id}
                      type="button"
                      onClick={() => setSelectedEvent(evt)}
                      className="w-full text-left bg-white hover:bg-slate-50/80 border border-slate-200 rounded-2xl p-4 transition-colors cursor-pointer block"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h2 className="text-base font-bold text-slate-900 leading-snug">
                          {evt.title}
                        </h2>
                        <span className="tabular-nums text-sm font-bold text-emerald-700 shrink-0">
                          +{evt.points} điểm
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span className="font-mono tabular-nums">
                          {formatDateVN(evt.eventDate, true)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${statusMeta.colorClass}`}>
                          {statusMeta.text}
                        </span>
                      </div>

                      <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5">
                          {personalState.icon}
                          <span className={personalState.toneClass}>{personalState.label}</span>
                        </div>
                        <span className="text-slate-400 flex items-center gap-0.5 font-medium">
                          <span>Chi tiết</span>
                          <ChevronRight className="w-4 h-4" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: ĐIỂM RÈN LUYỆN */}
        {activeTab === 'points' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <label
                htmlFor="points-semester-select"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                Học kỳ tra cứu
              </label>
              <select
                id="points-semester-select"
                value={selectedSemesterId}
                onChange={(e) => setSelectedSemesterId(e.target.value)}
                className="w-full h-11 px-3 text-sm font-medium bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.isCurrent ? '(Học kỳ hiện tại)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-slate-900 text-white rounded-2xl p-6">
              <div className="text-xs font-medium text-slate-300">
                Tổng điểm rèn luyện sự kiện ({currentSemesterName})
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-4xl font-bold tabular-nums tracking-tight">
                  {totalApprovedPoints}
                </span>
                <span className="text-sm text-slate-300 font-medium">điểm được duyệt</span>
              </div>
              <div className="mt-3 pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-300">
                <span>Số sự kiện đã hoàn thành:</span>
                <span className="tabular-nums font-bold text-white">
                  {completedHistory.length} sự kiện
                </span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Lịch sử sự kiện đã ghi nhận điểm
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {completedHistory.length} bản ghi
                </span>
              </div>

              {completedHistory.length === 0 ? (
                <div className="p-8 text-center">
                  <Award className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-800">
                    Chưa có điểm sự kiện nào trong học kỳ này
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Điểm chỉ được cộng sau khi Ban tổ chức chốt và duyệt danh sách tham gia.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {completedHistory.map(({ participation, event }) => (
                    <button
                      key={participation.id}
                      type="button"
                      onClick={() => setSelectedEvent(event)}
                      className="w-full text-left px-4 py-3.5 hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {event.title}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono tabular-nums">
                            {formatDateVN(event.eventDate)}
                          </span>
                          {participation.note && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{participation.note}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="tabular-nums text-sm font-bold text-emerald-700 shrink-0">
                        +{event.points} điểm
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: CÁ NHÂN */}
        {activeTab === 'profile' && (
          <div className="space-y-4">
            {/* Thông tin sinh viên (Chỉ đọc) */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100">
                <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center font-bold text-base shrink-0">
                  {currentUser.fullName.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900 truncate">
                    {currentUser.fullName}
                  </h2>
                  <p className="text-xs font-mono text-slate-500 truncate">
                    {currentUser.email}
                  </p>
                </div>
              </div>

              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <dt className="text-slate-500 text-xs">Họ và tên</dt>
                  <dd className="font-semibold text-slate-900">{currentUser.fullName}</dd>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <dt className="text-slate-500 text-xs">Mã sinh viên</dt>
                  <dd className="font-mono font-bold text-slate-900">
                    {currentUser.studentCode}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <dt className="text-slate-500 text-xs">Lớp quản lý</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {currentUser.className}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1">
                  <dt className="text-slate-500 text-xs">Vai trò hệ thống</dt>
                  <dd className="font-medium text-slate-700">
                    {currentUser.role === 'admin' ? 'Quản trị viên (Admin)' : 'Sinh viên'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Đổi mật khẩu trực tiếp trên web */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-slate-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  Đổi mật khẩu trực tiếp trên web
                </h3>
              </div>

              {pwError && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 rounded-xl p-3 flex items-start gap-2 text-red-800 text-xs"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{pwError}</span>
                </div>
              )}

              {pwSuccess && (
                <div
                  role="status"
                  className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-start gap-2 text-emerald-900 text-xs font-medium"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{pwSuccess}</span>
                </div>
              )}

              <form onSubmit={handleChangePasswordSubmit} noValidate className="space-y-3.5">
                <div>
                  <label
                    htmlFor="profile-current-pw"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Mật khẩu hiện tại <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="profile-current-pw"
                      type={showCurrentPw ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => {
                        setCurrentPassword(e.target.value);
                        setPwError(null);
                      }}
                      placeholder="Nhập mật khẩu hiện tại"
                      className="w-full h-11 pl-3.5 pr-11 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPw((prev) => !prev)}
                      aria-label={showCurrentPw ? 'Ẩn mật khẩu hiện tại' : 'Hiện mật khẩu hiện tại'}
                      className="min-h-[44px] min-w-[44px] absolute right-0 top-0 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-new-pw"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Mật khẩu mới (tối thiểu 6 ký tự) <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="profile-new-pw"
                      type={showNewPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        setPwError(null);
                      }}
                      placeholder="Nhập mật khẩu mới"
                      className="w-full h-11 pl-3.5 pr-11 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw((prev) => !prev)}
                      aria-label={showNewPw ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
                      className="min-h-[44px] min-w-[44px] absolute right-0 top-0 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-confirm-new-pw"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Xác nhận mật khẩu mới <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="profile-confirm-new-pw"
                      type={showConfirmNewPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmNewPassword}
                      onChange={(e) => {
                        setConfirmNewPassword(e.target.value);
                        setPwError(null);
                      }}
                      placeholder="Nhập lại mật khẩu mới"
                      className="w-full h-11 pl-3.5 pr-11 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmNewPw((prev) => !prev)}
                      aria-label={
                        showConfirmNewPw
                          ? 'Ẩn xác nhận mật khẩu mới'
                          : 'Hiện xác nhận mật khẩu mới'
                      }
                      className="min-h-[44px] min-w-[44px] absolute right-0 top-0 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showConfirmNewPw ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={pwChanging}
                  className="w-full min-h-[48px] px-4 py-3 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{pwChanging ? 'Đang xác thực & cập nhật...' : 'Cập nhật mật khẩu mới'}</span>
                </button>
              </form>
            </div>

            {/* Đăng xuất */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <button
                type="button"
                onClick={logout}
                className="w-full min-h-[48px] px-4 py-3 bg-red-50 hover:bg-red-100 text-red-700 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Đăng xuất khỏi hệ thống</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Màn hình Chi tiết sự kiện */}
      {selectedEvent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-detail-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                Chi tiết sự kiện rèn luyện
              </span>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                aria-label="Đóng chi tiết sự kiện"
                className="min-h-[40px] min-w-[40px] -mr-2 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span
                    className={`text-xs font-bold ${
                      EVENT_STATUS_LABELS[selectedEvent.status].colorClass
                    }`}
                  >
                    {EVENT_STATUS_LABELS[selectedEvent.status].text}
                  </span>
                  <span className="tabular-nums text-sm font-bold text-emerald-700">
                    +{selectedEvent.points} điểm rèn luyện
                  </span>
                </div>
                <h2
                  id="event-detail-title"
                  className="text-lg font-bold text-slate-900 leading-snug"
                >
                  {selectedEvent.title}
                </h2>
                <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                  Thời gian tổ chức: {formatDateVN(selectedEvent.eventDate, true)}
                </p>
              </div>

              {(() => {
                const myPart = myParticipationByEventId[selectedEvent.id];
                const isEnded =
                  selectedEvent.status === 'finalized' || selectedEvent.status === 'reviewing';

                if (isEnded || myPart) {
                  const state = renderPersonalParticipationState(selectedEvent);
                  return (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                      <div className="text-xs font-semibold text-slate-500">
                        Trạng thái ghi nhận cá nhân ({currentUser.studentCode})
                      </div>
                      <div className="flex items-center gap-2 text-sm">
                        {state.icon}
                        <span className={state.toneClass}>{state.label}</span>
                      </div>
                      {myPart?.note && (
                        <div className="text-xs text-slate-600 pt-1 border-t border-slate-200/80">
                          Ghi chú: {myPart.note}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                      <QrCode className="w-4 h-4 text-slate-700" />
                      <span>Cổng điểm danh trực tuyến (Giai đoạn 2)</span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Trạng thái cổng Check-in:{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedEvent.isCheckInOpen ? 'Đang mở' : 'Chưa mở'}
                      </span>{' '}
                      · Check-out:{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedEvent.isCheckOutOpen ? 'Đang mở' : 'Chưa mở'}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      Vui lòng theo dõi lịch tổ chức và có mặt đúng giờ để Ban tổ chức điểm danh.
                    </p>
                  </div>
                );
              })()}

              <div>
                <h3 className="text-xs font-bold text-slate-700 mb-1.5">
                  Nội dung & Yêu cầu sự kiện
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                  {selectedEvent.description || 'Chưa có mô tả chi tiết cho sự kiện này.'}
                </p>
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50">
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="w-full min-h-[44px] bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Bottom Navigation */}
      <nav
        aria-label="Điều hướng phân hệ sinh viên"
        className="fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200"
      >
        <div className="max-w-lg mx-auto h-full grid grid-cols-3">
          <button
            type="button"
            onClick={() => setActiveTab('events')}
            className={`relative flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
              activeTab === 'events'
                ? 'text-slate-900 font-bold'
                : 'text-slate-500 hover:text-slate-800 font-medium'
            }`}
          >
            {activeTab === 'events' && (
              <span className="absolute top-0 inset-x-8 h-0.5 bg-slate-900 rounded-b-full" />
            )}
            <Calendar className="w-5 h-5" />
            <span className="text-[11px] mt-1">Sự kiện</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('points')}
            className={`relative flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
              activeTab === 'points'
                ? 'text-slate-900 font-bold'
                : 'text-slate-500 hover:text-slate-800 font-medium'
            }`}
          >
            {activeTab === 'points' && (
              <span className="absolute top-0 inset-x-8 h-0.5 bg-slate-900 rounded-b-full" />
            )}
            <Award className="w-5 h-5" />
            <span className="text-[11px] mt-1">Điểm rèn luyện</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`relative flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
              activeTab === 'profile'
                ? 'text-slate-900 font-bold'
                : 'text-slate-500 hover:text-slate-800 font-medium'
            }`}
          >
            {activeTab === 'profile' && (
              <span className="absolute top-0 inset-x-8 h-0.5 bg-slate-900 rounded-b-full" />
            )}
            <User className="w-5 h-5" />
            <span className="text-[11px] mt-1">Cá nhân</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
