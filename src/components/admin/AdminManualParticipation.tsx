import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ParticipationDoc, UserDoc } from '../../types/models';
import {
  formatDateVN,
  isValidStudentCodeFormat,
  normalizeStudentCode,
} from '../../utils/logic';

interface Props {
  preselectedEventId?: string;
}

export const AdminManualParticipation: React.FC<Props> = ({ preselectedEventId }) => {
  const {
    events,
    selectedSemesterId,
    users,
    participations,
    upsertManualParticipation,
    removeParticipation,
  } = useApp();

  const semesterEvents = useMemo(() => {
    const list = events.filter(
      (e) => !selectedSemesterId || e.semesterId === selectedSemesterId
    );
    return list.length > 0 ? list : events;
  }, [events, selectedSemesterId]);

  const [targetEventId, setTargetEventId] = useState<string>(
    () => preselectedEventId || semesterEvents[0]?.id || ''
  );
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [noteByStudentCode, setNoteByStudentCode] = useState<Record<string, string>>({});
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Form thêm nhanh sinh viên lẻ chưa có trong danh sách
  const [quickCode, setQuickCode] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickClass, setQuickClass] = useState('');
  const [quickNote, setQuickNote] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);

  // Danh sách các Lớp hiện có
  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    users.forEach((u) => {
      if (u.className) set.add(u.className.toUpperCase());
    });
    return Array.from(set).sort();
  }, [users]);

  // Bản ghi tham gia của sự kiện đang chọn
  const eventParticipationsByCode = useMemo(() => {
    const map: Record<string, ParticipationDoc> = {};
    participations
      .filter((p) => p.eventId === targetEventId)
      .forEach((p) => {
        map[p.studentCode] = p;
      });
    return map;
  }, [participations, targetEventId]);

  // Lọc danh sách sinh viên theo Lớp & Mã SV / Họ tên
  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users
      .filter((u) => (classFilter === 'ALL' ? true : u.className.toUpperCase() === classFilter))
      .filter((u) => {
        if (!q) return true;
        return (
          u.studentCode.toLowerCase().includes(q) ||
          u.fullName.toLowerCase().includes(q) ||
          u.className.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.studentCode.localeCompare(b.studentCode));
  }, [users, classFilter, searchQuery]);

  const handleToggleStudent = async (student: UserDoc, currentlyApproved: boolean) => {
    setFeedbackMsg(null);
    if (!targetEventId) return;

    if (currentlyApproved) {
      await removeParticipation(targetEventId, student.studentCode);
      setFeedbackMsg(
        `Đã gỡ trạng thái tham gia của sinh viên ${student.fullName} (${student.studentCode}).`
      );
    } else {
      const noteValue =
        noteByStudentCode[student.studentCode] ??
        eventParticipationsByCode[student.studentCode]?.note ??
        '';
      await upsertManualParticipation({
        eventId: targetEventId,
        studentCode: student.studentCode,
        fullName: student.fullName,
        className: student.className,
        note: noteValue,
      });
      setFeedbackMsg(
        `Đã ghi nhận tham gia thủ công cho sinh viên ${student.fullName} (${student.studentCode}).`
      );
    }
  };

  const handleUpdateNoteOnly = async (student: UserDoc) => {
    if (!targetEventId) return;
    const noteValue =
      noteByStudentCode[student.studentCode] ??
      eventParticipationsByCode[student.studentCode]?.note ??
      '';
    await upsertManualParticipation({
      eventId: targetEventId,
      studentCode: student.studentCode,
      fullName: student.fullName,
      className: student.className,
      note: noteValue,
    });
    setFeedbackMsg(`Đã lưu ghi chú cho sinh viên ${student.studentCode}.`);
  };

  const handleQuickAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickError(null);
    setFeedbackMsg(null);

    if (!targetEventId) {
      setQuickError('Vui lòng chọn sự kiện.');
      return;
    }

    const code = normalizeStudentCode(quickCode);
    if (!code || !isValidStudentCodeFormat(code)) {
      setQuickError('Mã sinh viên không hợp lệ (ví dụ hợp lệ: CT110159).');
      return;
    }
    if (!quickName.trim() || !quickClass.trim()) {
      setQuickError('Vui lòng nhập đầy đủ Họ và tên và Lớp của sinh viên.');
      return;
    }

    await upsertManualParticipation({
      eventId: targetEventId,
      studentCode: code,
      fullName: quickName.trim(),
      className: quickClass.trim().toUpperCase(),
      note: quickNote.trim(),
    });

    setFeedbackMsg(
      `Đã thêm và duyệt tham gia lẻ cho sinh viên ${quickName.trim()} (${code}).`
    );
    setQuickCode('');
    setQuickName('');
    setQuickClass('');
    setQuickNote('');
  };

  const selectedEvent = events.find((e) => e.id === targetEventId);
  const approvedCount = Object.values(eventParticipationsByCode).filter(
    (p) => p.status === 'approved'
  ).length;

  return (
    <div className="space-y-6">
      {/* Chọn sự kiện & Tìm kiếm sinh viên */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Cập nhật tham gia thủ công theo sự kiện
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tìm sinh viên theo Lớp hoặc Mã sinh viên để tick thêm/gỡ trạng thái tham gia lẻ (<span className="font-mono">source: 'manual'</span>) kèm ghi chú.
            </p>
          </div>
          {selectedEvent && (
            <div className="text-xs font-mono tabular-nums text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 shrink-0">
              Đã ghi nhận:{' '}
              <strong className="text-slate-900">{approvedCount} sinh viên</strong> · Điểm cộng:{' '}
              <strong className="text-emerald-700">+{selectedEvent.points} điểm</strong>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="manual-event-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Sự kiện đang điểm danh
            </label>
            <select
              id="manual-event-select"
              value={targetEventId}
              onChange={(e) => setTargetEventId(e.target.value)}
              className="w-full h-10 px-3 text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {semesterEvents.map((evt) => (
                <option key={evt.id} value={evt.id}>
                  {evt.title} ({formatDateVN(evt.eventDate)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="manual-class-filter"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Lọc theo Lớp
            </label>
            <select
              id="manual-class-filter"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full h-10 px-3 text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="ALL">Tất cả các lớp ({users.length} SV)</option>
              {availableClasses.map((cls) => (
                <option key={cls} value={cls}>
                  Lớp {cls}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="manual-student-search"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Tìm theo Mã sinh viên / Họ tên
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="manual-student-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nhập mã SV (VD: CT110159) hoặc tên..."
                className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>
        </div>

        {feedbackMsg && (
          <div
            role="status"
            className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center gap-2 text-xs text-emerald-900 font-medium"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{feedbackMsg}</span>
          </div>
        )}
      </div>

      {/* Bảng tick thêm / gỡ tham gia và nhập ghi chú */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Danh sách sinh viên ({filteredStudents.length})
          </h3>
          <span className="text-xs text-slate-500">
            Tick để ghi nhận tham gia hoặc gỡ bỏ
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500">
                <th className="py-3 px-4 w-16 text-center">Có mặt</th>
                <th className="py-3 px-4">Mã sinh viên</th>
                <th className="py-3 px-4">Họ và tên</th>
                <th className="py-3 px-4">Lớp</th>
                <th className="py-3 px-4">Nguồn ghi nhận</th>
                <th className="py-3 px-4">Ghi chú tham gia</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredStudents.map((stu) => {
                const part = eventParticipationsByCode[stu.studentCode];
                const isApproved = part?.status === 'approved';
                const currentNote =
                  noteByStudentCode[stu.studentCode] !== undefined
                    ? noteByStudentCode[stu.studentCode]
                    : part?.note || '';

                return (
                  <tr
                    key={stu.studentCode}
                    className={
                      isApproved ? 'bg-emerald-50/40 hover:bg-emerald-50/70' : 'hover:bg-slate-50'
                    }
                  >
                    <td className="py-3 px-4 text-center">
                      <input
                        type="checkbox"
                        aria-label={`Đánh dấu tham gia cho ${stu.studentCode}`}
                        checked={isApproved}
                        onChange={() => handleToggleStudent(stu, isApproved)}
                        className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">
                      {stu.studentCode}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{stu.fullName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">
                      {stu.className}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {part ? (
                        <span className="font-mono font-medium">
                          {part.source} ({part.status})
                        </span>
                      ) : (
                        <span className="text-slate-400">Chưa tham gia</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="text"
                        aria-label={`Ghi chú cho ${stu.studentCode}`}
                        value={currentNote}
                        onChange={(e) =>
                          setNoteByStudentCode((prev) => ({
                            ...prev,
                            [stu.studentCode]: e.target.value,
                          }))
                        }
                        placeholder="Nhập ghi chú (VD: Ban tổ chức, bù điểm danh)..."
                        className="w-full min-w-[200px] h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                      />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {isApproved ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUpdateNoteOnly(stu)}
                            className="h-8 px-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
                          >
                            Lưu ghi chú
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStudent(stu, true)}
                            className="h-8 px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Gỡ</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleToggleStudent(stu, false)}
                          className="h-8 px-3 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Thêm tham gia</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Form bổ sung nhanh sinh viên lẻ chưa có trong danh sách */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex items-center gap-2 mb-3">
          <UserPlus className="w-4 h-4 text-slate-700" />
          <h3 className="text-sm font-bold text-slate-900">
            Bổ sung nhanh sinh viên mới vào sự kiện (nếu chưa có trong danh sách lớp)
          </h3>
        </div>

        {quickError && (
          <div className="mb-4 bg-red-50 border border-red-200 text-red-800 rounded-xl p-3 text-xs">
            {quickError}
          </div>
        )}

        <form
          onSubmit={handleQuickAddManual}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
        >
          <div>
            <label
              htmlFor="quick-student-code"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Mã sinh viên <span className="text-red-600">*</span>
            </label>
            <input
              id="quick-student-code"
              type="text"
              value={quickCode}
              onChange={(e) => setQuickCode(e.target.value.toUpperCase())}
              placeholder="VD: CT110299"
              className="w-full h-10 px-3 text-xs font-mono uppercase border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="quick-student-name"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Họ và tên <span className="text-red-600">*</span>
            </label>
            <input
              id="quick-student-name"
              type="text"
              value={quickName}
              onChange={(e) => setQuickName(e.target.value)}
              placeholder="VD: Đặng Quốc Huy"
              className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="quick-student-class"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Lớp <span className="text-red-600">*</span>
            </label>
            <input
              id="quick-student-class"
              type="text"
              value={quickClass}
              onChange={(e) => setQuickClass(e.target.value.toUpperCase())}
              placeholder="VD: CT7B"
              className="w-full h-10 px-3 text-xs font-mono uppercase border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="quick-student-note"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Ghi chú
            </label>
            <input
              id="quick-student-note"
              type="text"
              value={quickNote}
              onChange={(e) => setQuickNote(e.target.value)}
              placeholder="VD: Điểm danh bổ sung"
              className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <button
            type="submit"
            className="h-10 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm & Duyệt</span>
          </button>
        </form>
      </div>
    </div>
  );
};
