import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ExcelParsedRow, ExcelParseResult } from '../../types/models';
import { formatDateVN, parseAttendanceSheetRows } from '../../utils/logic';

interface Props {
  preselectedEventId?: string;
}

const SAMPLE_SHEET_AOA: unknown[][] = [
  ['DANH SÁCH SINH VIÊN THAM GIA TỌA ĐÀM NGHIÊN CỨU KHOA HỌC & MẬT MÃ HẬU LƯỢNG TỬ'],
  ['Đơn vị tổ chức: Đoàn Thanh niên & Khoa An toàn thông tin - Học viện Kỹ thuật Mật mã'],
  [],
  ['STT', 'Mã sinh viên', 'Họ và tên', 'Lớp', 'Có mặt', 'Ghi chú'],
  [1, 'ct110159', 'Trần Hoàng Bảo', 'CT7A', 'X', 'Tham gia đầy đủ'],
  [2, 'AT190204', 'Lê Thu Hà', 'AT19B', 'x', 'Đặt câu hỏi thảo luận'],
  [3, 'AT190315', 'Phạm Quốc Khánh', 'AT19B', 'X', 'Báo cáo viên sinh viên'],
  [4, 'DT060118', 'Vũ Ngọc Ánh', 'DT6A', '', 'Vắng có phép'],
  [5, 'CT110501', 'Hoàng Đức Minh', 'CT7B', 'X', 'Sinh viên mới từ Excel'],
  [6, '', 'Nguyễn Văn Thiếu Mã', 'CT7A', 'X', 'Dòng lỗi thiếu mã SV'],
  [7, 'CT110159', 'Trần Hoàng Bảo (Bản ghi trùng)', 'CT7A', 'X', 'Trùng mã SV trong file'],
];

export const AdminExcelImport: React.FC<Props> = ({ preselectedEventId }) => {
  const { events, selectedSemesterId, importExcelParticipations } = useApp();

  const semesterEvents = useMemo(() => {
    const list = events.filter(
      (e) => !selectedSemesterId || e.semesterId === selectedSemesterId
    );
    return list.length > 0 ? list : events;
  }, [events, selectedSemesterId]);

  const [targetEventId, setTargetEventId] = useState<string>(
    () => preselectedEventId || semesterEvents[0]?.id || ''
  );
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<ExcelParseResult | null>(null);
  const [previewRows, setPreviewRows] = useState<ExcelParsedRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [saveErrorMsg, setSaveErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const applyParsedSheet = (rows2D: unknown[][], fileName: string) => {
    setSaveSuccessMsg(null);
    setSaveErrorMsg(null);
    setUploadedFileName(fileName);
    const result = parseAttendanceSheetRows(rows2D);
    setParseResult(result);
    setPreviewRows(result.rows);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setSaveErrorMsg('File Excel không có trang tính (sheet) nào.');
        return;
      }
      const worksheet = workbook.Sheets[firstSheetName];
      const rows2D = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
        header: 1,
        defval: '',
      });
      applyParsedSheet(rows2D, file.name);
    } catch (err: unknown) {
      setSaveErrorMsg(
        err instanceof Error ? err.message : 'Không thể đọc file Excel. Vui lòng kiểm tra định dạng .xlsx/.xls.'
      );
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Tải file Excel mẫu chuẩn thực tế về máy
  const handleDownloadTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet(SAMPLE_SHEET_AOA);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'DanhSachThamGia');
    XLSX.writeFile(wb, 'Mau_Diem_Danh_Su_Kien_ACTVN.xlsx');
  };

  // Nạp dữ liệu mẫu thực tế trực tiếp để xem trước (Preview)
  const handleLoadSampleIntoPreview = () => {
    const ws = XLSX.utils.aoa_to_sheet(SAMPLE_SHEET_AOA);
    const rows2D = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
    });
    applyParsedSheet(rows2D, 'Mau_Diem_Danh_Su_Kien_ACTVN.xlsx');
  };

  // Loại bỏ một dòng khỏi bảng xem trước
  const handleRemoveRow = (rowIndex: number) => {
    setPreviewRows((prev) => prev.filter((r) => r.rowIndex !== rowIndex));
  };

  // Loại bỏ toàn bộ các dòng lỗi trong bảng xem trước
  const handleRemoveAllErrorRows = () => {
    setPreviewRows((prev) => prev.filter((r) => r.isValid));
  };

  // Thống kê động trên bảng Preview hiện tại
  const previewStats = useMemo(() => {
    const validAttended = previewRows.filter((r) => r.isValid && r.isAttended);
    const validAbsent = previewRows.filter((r) => r.isValid && !r.isAttended);
    const errors = previewRows.filter((r) => !r.isValid);
    const duplicates = previewRows.filter((r) => r.isDuplicate);
    return {
      total: previewRows.length,
      validAttended,
      validAbsent,
      errors,
      duplicates,
    };
  }, [previewRows]);

  const handleConfirmSave = async () => {
    setSaveErrorMsg(null);
    setSaveSuccessMsg(null);

    if (!targetEventId) {
      setSaveErrorMsg('Vui lòng chọn sự kiện cần import danh sách.');
      return;
    }

    if (previewStats.errors.length > 0) {
      setSaveErrorMsg(
        `Còn ${previewStats.errors.length} dòng lỗi đang tô đỏ. Vui lòng bấm "Loại bỏ tất cả dòng lỗi" hoặc xóa từng dòng lỗi trước khi lưu.`
      );
      return;
    }

    if (previewStats.validAttended.length === 0) {
      setSaveErrorMsg(
        'Không có dòng hợp lệ nào được đánh dấu Có mặt = "X" để lưu vào cơ sở dữ liệu.'
      );
      return;
    }

    setSaving(true);
    try {
      const res = await importExcelParticipations(
        targetEventId,
        previewStats.validAttended
      );
      const evtTitle = events.find((e) => e.id === targetEventId)?.title || '';
      setSaveSuccessMsg(
        `Đã lưu thành công ${res.savedCount} sinh viên có mặt ("X") vào sự kiện "${evtTitle}" (tạo mới ${res.newUsersCount} hồ sơ sinh viên chưa có tài khoản, giữ nguyên quyền của các tài khoản đã có).`
      );
      setParseResult(null);
      setPreviewRows([]);
      setUploadedFileName(null);
    } catch (err: unknown) {
      setSaveErrorMsg(
        err instanceof Error ? err.message : 'Đã xảy ra lỗi khi lưu dữ liệu vào Firestore.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Bước 1: Chọn sự kiện & Tải file Excel */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Import danh sách tham gia từ Excel (.xlsx / .xls)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tự động bỏ qua dòng tiêu đề tên sự kiện phía trên, định vị cột{' '}
              <span className="font-mono font-semibold text-slate-700">Mã sinh viên</span> và chỉ ghi nhận trạng thái{' '}
              <span className="font-mono font-semibold text-emerald-700">approved</span> cho sinh viên có cột{' '}
              <span className="font-mono font-semibold text-slate-700">Có mặt = "X"</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="h-9 px-3.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Tải file mẫu (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={handleLoadSampleIntoPreview}
              className="h-9 px-3.5 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-xl inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Xem thử dữ liệu mẫu</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-end">
          <div>
            <label
              htmlFor="import-event-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              1. Chọn sự kiện cần import danh sách <span className="text-red-600">*</span>
            </label>
            <select
              id="import-event-select"
              value={targetEventId}
              onChange={(e) => setTargetEventId(e.target.value)}
              className="w-full h-11 px-3.5 text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {semesterEvents.map((evt) => (
                <option key={evt.id} value={evt.id}>
                  {evt.title} ({formatDateVN(evt.eventDate)} · +{evt.points} điểm)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="excel-file-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              2. Tải lên file điểm danh (.xlsx, .xls)
            </label>
            <div className="flex items-center gap-3">
              <input
                ref={fileInputRef}
                id="excel-file-input"
                type="file"
                accept=".xlsx,.xls"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-11 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0"
              >
                <Upload className="w-4 h-4" />
                <span>Chọn file Excel từ máy tính</span>
              </button>
              {uploadedFileName && (
                <span className="text-xs font-mono text-slate-600 truncate">
                  Đã nạp: {uploadedFileName}
                </span>
              )}
            </div>
          </div>
        </div>

        {saveSuccessMsg && (
          <div
            role="status"
            className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3 text-emerald-900 text-xs font-medium"
          >
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <span>{saveSuccessMsg}</span>
          </div>
        )}

        {saveErrorMsg && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-red-800 text-xs font-medium"
          >
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <span>{saveErrorMsg}</span>
          </div>
        )}

        {parseResult?.fatalError && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-red-800 text-xs font-medium"
          >
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <span>{parseResult.fatalError}</span>
          </div>
        )}
      </div>

      {/* Bước 2: Xem trước (Preview) bắt buộc trước khi lưu */}
      {parseResult && !parseResult.fatalError && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden space-y-0">
          <div className="p-5 border-b border-slate-200 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Bước Xem trước (Preview) & Kiểm tra dữ liệu trước khi lưu
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Định vị dòng tiêu đề cột tại dòng thứ{' '}
                  <span className="font-mono font-bold text-slate-800">
                    {parseResult.headerRowIndex}
                  </span>
                  {parseResult.detectedEventTitle && (
                    <>
                      {' '}
                      · Tiêu đề phát hiện trên file:{' '}
                      <span className="font-semibold text-slate-700">
                        "{parseResult.detectedEventTitle}"
                      </span>
                    </>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
                {previewStats.errors.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRemoveAllErrorRows}
                    className="h-10 px-3.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Loại bỏ tất cả dòng lỗi ({previewStats.errors.length})</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={saving || previewStats.validAttended.length === 0}
                  onClick={handleConfirmSave}
                  className="h-10 px-5 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {saving
                      ? 'Đang ghi WriteBatch...'
                      : `Xác nhận lưu (${previewStats.validAttended.length} SV có mặt)`}
                  </span>
                </button>
              </div>
            </div>

            {/* Thống kê số dòng hợp lệ / vắng / lỗi / trùng lặp */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
                <div className="text-[11px] font-semibold text-emerald-800">
                  Hợp lệ & Có mặt ("X")
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-emerald-900 mt-0.5">
                  {previewStats.validAttended.length} dòng
                </div>
                <div className="text-[11px] text-emerald-700 mt-0.5">
                  Sẽ lưu trạng thái approved
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div className="text-[11px] font-semibold text-slate-600">
                  Vắng mặt (Không đánh dấu X)
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {previewStats.validAbsent.length} dòng
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Tự động bỏ qua khi lưu
                </div>
              </div>

              <div className="bg-red-50/80 border border-red-200 rounded-xl p-3">
                <div className="text-[11px] font-semibold text-red-800">
                  Dòng lỗi định dạng / thiếu mã
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-red-900 mt-0.5">
                  {previewStats.errors.length} dòng
                </div>
                <div className="text-[11px] text-red-700 mt-0.5">
                  Cần loại bỏ trước khi lưu
                </div>
              </div>

              <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-3">
                <div className="text-[11px] font-semibold text-amber-800">
                  Trùng Mã sinh viên trong file
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-amber-900 mt-0.5">
                  {previewStats.duplicates.length} dòng
                </div>
                <div className="text-[11px] text-amber-700 mt-0.5">
                  Đã đánh dấu trong danh sách lỗi
                </div>
              </div>
            </div>
          </div>

          {/* Bảng chi tiết từng dòng đã phân tích */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500">
                  <th className="py-2.5 px-3">Dòng Excel</th>
                  <th className="py-2.5 px-3">STT</th>
                  <th className="py-2.5 px-3">Mã sinh viên</th>
                  <th className="py-2.5 px-3">Họ và tên</th>
                  <th className="py-2.5 px-3">Lớp</th>
                  <th className="py-2.5 px-3 text-center">Có mặt</th>
                  <th className="py-2.5 px-3">Ghi chú</th>
                  <th className="py-2.5 px-3">Trạng thái kiểm tra</th>
                  <th className="py-2.5 px-3 text-right">Xóa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {previewRows.map((row) => {
                  const isErrorRow = !row.isValid;
                  return (
                    <tr
                      key={row.rowIndex}
                      className={
                        isErrorRow
                          ? 'bg-red-50/90 hover:bg-red-100/80 text-red-950'
                          : row.isAttended
                          ? 'hover:bg-slate-50'
                          : 'bg-slate-50/50 text-slate-500'
                      }
                    >
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        #{row.rowIndex}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{row.stt}</td>
                      <td className="py-2.5 px-3 font-mono font-bold">
                        {row.studentCode || <span className="text-red-600 italic">(Trống)</span>}
                      </td>
                      <td className="py-2.5 px-3 font-medium">{row.fullName}</td>
                      <td className="py-2.5 px-3 font-mono">{row.className}</td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold">
                        {row.isAttended ? (
                          <span className="text-emerald-700">X</span>
                        ) : (
                          <span className="text-slate-400">{row.rawAttended || '—'}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 max-w-xs truncate">{row.note || '—'}</td>
                      <td className="py-2.5 px-3">
                        {isErrorRow ? (
                          <span className="font-semibold text-red-700">
                            Lỗi: {row.errorReason}
                          </span>
                        ) : row.isAttended ? (
                          <span className="font-semibold text-emerald-700">
                            Hợp lệ · Sẽ lưu (approved)
                          </span>
                        ) : (
                          <span className="text-slate-500">
                            Không đánh dấu X · Bỏ qua
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.rowIndex)}
                          aria-label={`Loại bỏ dòng ${row.rowIndex}`}
                          className="h-7 px-2 text-xs font-semibold text-red-600 hover:bg-red-100 rounded-lg transition-colors cursor-pointer"
                        >
                          Loại bỏ
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!parseResult && (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <FileSpreadsheet className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-800">
            Chưa có file Excel nào được tải lên
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto leading-relaxed">
            Chọn một sự kiện ở phía trên và tải lên file <span className="font-mono">.xlsx</span> có chứa 6 cột (<span className="font-mono">STT, Mã sinh viên, Họ và tên, Lớp, Có mặt, Ghi chú</span>), hoặc bấm <strong>"Xem thử dữ liệu mẫu"</strong> để kiểm tra quy trình Preview.
          </p>
        </div>
      )}
    </div>
  );
};
