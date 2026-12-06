import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Eye,
  Search,
  Shield,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { EventDoc, UserDoc, UserRole } from '../../types/models';
import {
  calculateApprovedPointsForSemester,
  canAdminToggleRole,
  formatDateVN,
} from '../../utils/logic';

export const AdminUsersRoles: React.FC = () => {
  const {
    currentUser,
    users,
    semesters,
    selectedSemesterId,
    events,
    participations,
    toggleUserAdminRole,
  } = useApp();

  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'student' | 'admin'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Xem chi tiết hồ sơ sinh viên
  const [inspectedUser, setInspectedUser] = useState<UserDoc | null>(null);
  const [inspectSemesterId, setInspectSemesterId] = useState<string>(selectedSemesterId);

  // Hộp thoại xác nhận Bổ nhiệm / Thu hồi quyền Admin
  const [roleChangeTarget, setRoleChangeTarget] = useState<{
    user: UserDoc;
    nextRole: UserRole;
  } | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const eventsById = useMemo(() => {
    const map: Record<string, EventDoc> = {};
    events.forEach((e) => {
      map[e.id] = e;
    });
    return map;
  }, [events]);

  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    users.forEach((u) => {
      if (u.className) set.add(u.className.toUpperCase());
    });
    return Array.from(set).sort();
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users
      .filter((u) => (classFilter === 'ALL' ? true : u.className.toUpperCase() === classFilter))
      .filter((u) => (roleFilter === 'ALL' ? true : u.role === roleFilter))
      .filter((u) => {
        if (!q) return true;
        return (
          u.studentCode.toLowerCase().includes(q) ||
          u.fullName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
        return a.studentCode.localeCompare(b.studentCode);
      });
  }, [users, classFilter, roleFilter, searchQuery]);

  // Tính nhanh điểm học kỳ đang chọn cho bảng danh sách
  const pointsByStudentCode = useMemo(() => {
    const map: Record<string, number> = {};
    users.forEach((u) => {
      const stuParts = participations.filter((p) => p.studentCode === u.studentCode);
      map[u.studentCode] = calculateApprovedPointsForSemester(
        stuParts,
        eventsById,
        selectedSemesterId
      );
    });
    return map;
  }, [users, participations, eventsById, selectedSemesterId]);

  const handleRequestRoleToggle = (user: UserDoc) => {
    setErrorMsg(null);
    setFeedbackMsg(null);

    if (!currentUser) return;
    const check = canAdminToggleRole(currentUser.studentCode, user.studentCode);
    if (!check.allowed) {
      setErrorMsg(check.reason);
      return;
    }

    const nextRole: UserRole = user.role === 'admin' ? 'student' : 'admin';
    setRoleChangeTarget({ user, nextRole });
  };

  const handleConfirmRoleChange = async () => {
    if (!roleChangeTarget) return;
    setErrorMsg(null);
    try {
      await toggleUserAdminRole(
        roleChangeTarget.user.studentCode,
        roleChangeTarget.nextRole
      );
      setFeedbackMsg(
        roleChangeTarget.nextRole === 'admin'
          ? `Đã bổ nhiệm quyền Quản trị viên (Admin) cho ${roleChangeTarget.user.fullName} (${roleChangeTarget.user.studentCode}).`
          : `Đã thu hồi quyền Quản trị viên của ${roleChangeTarget.user.fullName} (${roleChangeTarget.user.studentCode}).`
      );
      setRoleChangeTarget(null);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể thay đổi quyền tài khoản.');
      setRoleChangeTarget(null);
    }
  };

  // Dữ liệu chi tiết của sinh viên đang xem
  const inspectedParticipations = useMemo(() => {
    if (!inspectedUser) return [];
    const activeSem = inspectSemesterId || selectedSemesterId;
    return participations
      .filter(
        (p) =>
          p.studentCode === inspectedUser.studentCode &&
          (!activeSem || p.semesterId === activeSem)
      )
      .map((p) => ({
        participation: p,
        event: eventsById[p.eventId],
      }))
      .filter((item) => Boolean(item.event));
  }, [inspectedUser, participations, inspectSemesterId, selectedSemesterId, eventsById]);

  const inspectedTotalPoints = useMemo(() => {
    if (!inspectedUser) return 0;
    const activeSem = inspectSemesterId || selectedSemesterId;
    const stuParts = participations.filter(
      (p) => p.studentCode === inspectedUser.studentCode
    );
    return calculateApprovedPointsForSemester(stuParts, eventsById, activeSem);
  }, [inspectedUser, participations, eventsById, inspectSemesterId, selectedSemesterId]);

  return (
    <div className="space-y-6 text-[#1C1917]">
      {/* Bộ lọc Lớp, Vai trò & Tìm kiếm tức thì */}
      <div className="bg-[#FFFFFF] border border-[#EFE6E0] rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 border-b border-[#EFE6E0] pb-4">
          <div>
            <h2 className="text-base font-bold text-[#1C1917]">
              Quản lý Sinh viên, Lớp & Phân quyền Admin
            </h2>
          </div>
          <div className="text-xs font-mono tabular-nums text-[#78716C]">
            Tổng số hồ sơ: <strong className="text-[#1C1917]">{users.length}</strong> · Admin:{' '}
            <strong className="text-[#1C1917]">
              {users.filter((u) => u.role === 'admin').length}
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="users-search-input"
              className="block text-xs font-semibold text-[#1C1917] mb-1.5"
            >
              Tìm kiếm tức thì (Mã SV / Họ tên)
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="users-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nhập mã sinh viên hoặc họ tên..."
                className="w-full h-10 pl-9 pr-3 text-sm bg-[#FFFFFF] border border-[#E7E5E4] text-[#1C1917] rounded-xl focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="users-class-select"
              className="block text-xs font-semibold text-[#1C1917] mb-1.5"
            >
              Bộ lọc theo Lớp
            </label>
            <select
              id="users-class-select"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full h-10 px-3 text-sm font-medium bg-[#FFFFFF] border border-[#E7E5E4] rounded-xl text-[#1C1917] focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
            >
              <option value="ALL">Tất cả các lớp ({availableClasses.length} lớp)</option>
              {availableClasses.map((cls) => (
                <option key={cls} value={cls}>
                  Lớp {cls}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="users-role-select"
              className="block text-xs font-semibold text-[#1C1917] mb-1.5"
            >
              Bộ lọc Vai trò
            </label>
            <select
              id="users-role-select"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'ALL' | 'student' | 'admin')}
              className="w-full h-10 px-3 text-sm font-medium bg-[#FFFFFF] border border-[#E7E5E4] rounded-xl text-[#1C1917] focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
            >
              <option value="ALL">Tất cả vai trò</option>
              <option value="student">Sinh viên (student)</option>
              <option value="admin">Quản trị viên (admin)</option>
            </select>
          </div>
        </div>

        {feedbackMsg && (
          <div
            role="status"
            className="bg-[#DCFCE7] border border-[#BBF7D0] rounded-xl px-4 py-3 flex items-center gap-2 text-xs text-[#15803D] font-medium"
          >
            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
            <span>{feedbackMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3 flex items-center gap-2 text-xs text-[#DC2626] font-medium"
          >
            <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Bảng danh sách Sinh viên & Phân quyền */}
      <div className="bg-[#FFFFFF] border border-[#EFE6E0] rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#EFE6E0] bg-[#FAF7F5] text-[11px] font-bold text-[#78716C]">
                <th className="py-3 px-4">Mã sinh viên</th>
                <th className="py-3 px-4">Họ và tên</th>
                <th className="py-3 px-4">Lớp</th>
                <th className="py-3 px-4">Trạng thái liên kết</th>
                <th className="py-3 px-4 text-right">Điểm rèn luyện kỳ này</th>
                <th className="py-3 px-4">Vai trò</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE6E0] text-sm">
              {filteredUsers.map((u) => {
                const isSelf = currentUser?.studentCode === u.studentCode;
                const pts = pointsByStudentCode[u.studentCode] || 0;

                return (
                  <tr key={u.studentCode} className="hover:bg-[#FAF7F5]/70 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-[#1C1917]">
                      {u.studentCode}
                      {isSelf && (
                        <span className="ml-2 text-[11px] font-sans font-semibold text-[#DC2626]">
                          (Bạn)
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => {
                          setInspectSemesterId(selectedSemesterId);
                          setInspectedUser(u);
                        }}
                        className="font-semibold text-[#1C1917] hover:underline text-left cursor-pointer"
                      >
                        {u.fullName}
                      </button>
                      <div className="text-xs font-mono text-[#78716C]">{u.email}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-semibold text-[#1C1917]">
                      {u.className}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {u.uid ? (
                        <span className="text-[#15803D] font-semibold">
                          Đã xác thực & kích hoạt
                        </span>
                      ) : (
                        <span className="text-[#78716C]">
                          Tạo từ Excel (Chưa đăng ký)
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-[#15803D]">
                      {pts} điểm
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {u.role === 'admin' ? (
                        <div>
                          <span className="font-bold text-[#1C1917]">Quản trị viên (admin)</span>
                          {u.promotedBy && (
                            <div className="text-[11px] text-[#78716C] font-mono">
                              Bổ nhiệm bởi: {u.promotedBy}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[#78716C] font-medium">Sinh viên (student)</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setInspectSemesterId(selectedSemesterId);
                            setInspectedUser(u);
                          }}
                          className="h-8 px-2.5 text-xs font-semibold text-[#9A3412] bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#FED7AA] rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Hồ sơ</span>
                        </button>

                        {u.role === 'student' ? (
                          <button
                            type="button"
                            onClick={() => handleRequestRoleToggle(u)}
                            className="h-8 px-2.5 text-xs font-semibold text-[#9A3412] bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#FED7AA] rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Shield className="w-3.5 h-3.5" />
                            <span>Bổ nhiệm Admin</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => handleRequestRoleToggle(u)}
                            title={
                              isSelf
                                ? 'Không thể tự gỡ quyền Admin của chính mình'
                                : 'Thu hồi quyền Admin'
                            }
                            className={`h-8 px-2.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1 transition-colors ${
                              isSelf
                                ? 'bg-[#F5F5F4] text-[#A8A29E] border border-[#E7E5E4] cursor-not-allowed'
                                : 'text-[#DC2626] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] cursor-pointer'
                            }`}
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>{isSelf ? 'Admin hiện tại' : 'Thu hồi Admin'}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Hồ sơ chi tiết sinh viên */}
      {inspectedUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-profile-modal-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[#FFFFFF] w-full max-w-xl rounded-2xl border border-[#EFE6E0] overflow-hidden shadow-lg max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-[#EFE6E0] flex items-center justify-between">
              <div>
                <h3
                  id="student-profile-modal-title"
                  className="text-base font-bold text-[#1C1917]"
                >
                  Hồ sơ rèn luyện sinh viên: {inspectedUser.fullName}
                </h3>
                <p className="text-xs font-mono text-[#78716C] mt-0.5">
                  Mã SV: {inspectedUser.studentCode} · Lớp: {inspectedUser.className} ·{' '}
                  {inspectedUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedUser(null)}
                aria-label="Đóng hồ sơ sinh viên"
                className="w-8 h-8 rounded-lg hover:bg-[#FAF7F5] flex items-center justify-center text-[#78716C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FAF7F5] border border-[#EFE6E0] rounded-xl p-4">
                <div>
                  <label
                    htmlFor="inspect-semester-select"
                    className="block text-xs font-semibold text-[#78716C] mb-1"
                  >
                    Chọn học kỳ xem điểm
                  </label>
                  <select
                    id="inspect-semester-select"
                    value={inspectSemesterId}
                    onChange={(e) => setInspectSemesterId(e.target.value)}
                    className="h-9 px-3 text-xs font-semibold bg-[#FFFFFF] border border-[#E7E5E4] rounded-lg text-[#1C1917] focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
                  >
                    {semesters.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="text-right">
                  <div className="text-xs text-[#78716C]">Tổng điểm được duyệt</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#15803D]">
                    +{inspectedTotalPoints} điểm
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold text-[#1C1917] mb-2.5">
                  Danh sách sự kiện đã ghi nhận ({inspectedParticipations.length})
                </h4>

                {inspectedParticipations.length === 0 ? (
                  <div className="border border-[#EFE6E0] rounded-xl p-6 text-center text-xs text-[#78716C]">
                    <Award className="w-6 h-6 text-[#A8A29E] mx-auto mb-1.5" />
                    Sinh viên chưa có bản ghi tham gia sự kiện nào trong học kỳ này.
                  </div>
                ) : (
                  <div className="border border-[#EFE6E0] rounded-xl divide-y divide-[#EFE6E0]">
                    {inspectedParticipations.map(({ participation, event }) => (
                      <div
                        key={participation.id}
                        className="p-3.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#1C1917] text-sm">
                            {event.title}
                          </div>
                          <div className="text-[#78716C] mt-0.5 font-mono">
                            {formatDateVN(event.eventDate)} · Nguồn: {participation.source} · Trạng thái:{' '}
                            <span className="font-semibold text-[#1C1917]">
                              {participation.status}
                            </span>
                          </div>
                          {participation.note && (
                            <div className="text-[#78716C] mt-1">
                              Ghi chú: {participation.note}
                            </div>
                          )}
                        </div>
                        <div className="font-mono tabular-nums font-bold text-sm shrink-0">
                          {participation.status === 'approved' ? (
                            <span className="text-[#15803D]">+{event.points} điểm</span>
                          ) : (
                            <span className="text-[#B45309]">Chờ duyệt</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-[#EFE6E0] bg-[#FAF7F5] flex justify-end">
              <button
                type="button"
                onClick={() => setInspectedUser(null)}
                className="h-9 px-4 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                Đóng hồ sơ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hộp thoại xác nhận Bổ nhiệm / Thu hồi quyền Admin */}
      {roleChangeTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[#FFFFFF] w-full max-w-md rounded-2xl border border-[#EFE6E0] p-6 shadow-lg">
            <div className="flex items-center gap-3 text-[#DC2626] mb-3">
              <Shield className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold text-[#1C1917]">
                {roleChangeTarget.nextRole === 'admin'
                  ? 'Xác nhận bổ nhiệm quyền Admin'
                  : 'Xác nhận thu hồi quyền Admin'}
              </h3>
            </div>

            <p className="text-sm text-[#78716C] leading-relaxed mb-4">
              {roleChangeTarget.nextRole === 'admin' ? (
                <>
                  Bạn sắp cấp quyền <strong>Quản trị viên (Admin)</strong> cho tài khoản{' '}
                  <strong>{roleChangeTarget.user.fullName}</strong> (
                  <span className="font-mono font-bold">
                    {roleChangeTarget.user.studentCode}
                  </span>
                  ). Tài khoản này sẽ có toàn quyền quản lý học kỳ, sự kiện, import Excel và phân quyền.
                </>
              ) : (
                <>
                  Bạn sắp thu hồi quyền <strong>Quản trị viên (Admin)</strong> của tài khoản{' '}
                  <strong>{roleChangeTarget.user.fullName}</strong> (
                  <span className="font-mono font-bold">
                    {roleChangeTarget.user.studentCode}
                  </span>
                  ) và chuyển về vai trò <strong>Sinh viên (student)</strong>.
                </>
              )}
            </p>

            <div className="bg-[#FAF7F5] border border-[#EFE6E0] rounded-xl p-3 text-xs text-[#78716C] font-mono mb-5">
              Người thực hiện (promotedBy): {currentUser?.studentCode}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRoleChangeTarget(null)}
                className="h-10 px-4 text-xs font-semibold text-[#DC2626] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-xl cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleConfirmRoleChange}
                className="h-10 px-4 text-xs font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-xl cursor-pointer"
              >
                {roleChangeTarget.nextRole === 'admin'
                  ? 'Xác nhận bổ nhiệm'
                  : 'Xác nhận thu hồi'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
