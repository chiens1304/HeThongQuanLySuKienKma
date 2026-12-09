import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  RefreshCw,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppealDoc, EventDoc, EventStatus, ParticipationDoc } from '../../types/models';
import {
  getSessionDisplayLabel,
  groupEventsByGroupId,
  isGroupedEvent,
} from '../../utils/multiSessionEvents';
import {
  calculateApprovedPointsForSemester,
  evaluateCheckInWindow,
  evaluateCheckOutWindow,
  evaluateEventRegistrationWindow,
  formatDateVN,
  formatPoints,
  formatUserFacingErrorMessage,
  getEffectiveEventPointsForParticipation,
  getEffectiveEventStatus,
  getOptimizedCloudinaryThumbnailUrl,
  getParticipationResultSummary,
  loadStudentWebNotifications,
  markAllStudentWebNotificationsRead,
  removeDefaultPasswordReminderNotification,
  StudentWebNotificationItem,
  syncStudentWebNotifications,
  toDateObject,
} from '../../utils/logic';
import {
  enqueueFloatingBanners,
  removeFloatingBannerByKey,
} from '../../utils/notificationBannerStack';
import {
  APPEAL_STATUS_LABELS,
  collectAppealNotificationCandidates,
  evaluateStudentEventAppealState,
  formatShortDeadlineVN,
} from '../../utils/appeals';
import { useServerClock } from '../../utils/serverClock';
import { CameraCaptureModal, CapturedWatermarkPhoto } from './CameraCaptureModal';
import { StudentAppealModal, StudentAppealModalState } from './StudentAppealModal';
import { StudentNotificationBanners } from './StudentNotificationBanners';

type StudentTab = 'events' | 'points' | 'notifications' | 'profile';
type EventFilterStatus = 'all' | 'upcoming' | 'ended';

const EVENT_STATUS_LABELS: Record<EventStatus, { text: string; colorClass: string }> = {
  upcoming: { text: 'Sắp diễn ra', colorClass: 'text-[#B45309]' },
  ongoing: { text: 'Đang diễn ra', colorClass: 'text-[#15803D]' },
  reviewing: { text: 'Đang đối soát', colorClass: 'text-[#B45309]' },
  finalized: { text: 'Đã kết thúc', colorClass: 'text-[#78716C]' },
};

export const StudentPortal: React.FC = () => {
  const {
    currentUser,
    semesters,
    selectedSemesterId,
    setSelectedSemesterId,
    events,
    participations,
    appeals,
    setViewMode,
    registerForEvent,
    registerForEvents,
    submitStudentMilestonePhoto,
    submitStudentAppeal,
    changePasswordOnWeb,
    logout,
  } = useApp();
  const serverNow = useServerClock();

  const [activeTab, setActiveTab] = useState<StudentTab>('events');
  const [statusFilter, setStatusFilter] = useState<EventFilterStatus>('all');
  const [selectedEvent, setSelectedEvent] = useState<EventDoc | null>(null);
  const [registeringEventId, setRegisteringEventId] = useState<string | null>(null);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [registerSuccess, setRegisterSuccess] = useState<string | null>(null);

  // State chọn buổi đăng ký cho sự kiện nhiều buổi (chỉ lưu các buổi chưa đăng ký đang được tick)
  const [selectedSessionIdsByGroup, setSelectedSessionIdsByGroup] = useState<
    Record<string, string[]>
  >({});
  const [registeringGroupId, setRegisteringGroupId] = useState<string | null>(null);
  const [groupFeedbackByGroupId, setGroupFeedbackByGroupId] = useState<
    Record<string, { type: 'success' | 'error'; text: string }>
  >({});

  const [submittingPhoto, setSubmittingPhoto] = useState(false);

  // State mở Camera trực tiếp và xem ảnh phóng to
  const [cameraModalState, setCameraModalState] = useState<{
    eventId: string;
    eventTitle: string;
    milestone: 'checkin' | 'checkout';
  } | null>(null);
  const [previewPhotoModal, setPreviewPhotoModal] = useState<{
    url: string;
    title: string;
    timestamp: string;
  } | null>(null);
  const [appealModalState, setAppealModalState] = useState<StudentAppealModalState | null>(null);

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

  const studentCode = currentUser?.studentCode || '';

  const [webNotifications, setWebNotifications] = useState<StudentWebNotificationItem[]>(() =>
    loadStudentWebNotifications(studentCode)
  );
  const [floatingBanners, setFloatingBanners] = useState<StudentWebNotificationItem[]>([]);
  const shownBannerKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    shownBannerKeysRef.current = new Set();
    setFloatingBanners([]);
    setWebNotifications(loadStudentWebNotifications(studentCode));
  }, [studentCode]);

  const eventsById = useMemo(() => {
    const map: Record<string, EventDoc> = {};
    events.forEach((e) => {
      map[e.id] = e;
    });
    return map;
  }, [events]);

  const myParticipations = useMemo(
    () => participations.filter((p) => p.studentCode === studentCode),
    [participations, studentCode]
  );

  const myParticipationByEventId = useMemo(() => {
    const map: Record<string, ParticipationDoc> = {};
    myParticipations.forEach((p) => {
      map[p.eventId] = p;
    });
    return map;
  }, [myParticipations]);

  const myAppeals = useMemo(() => {
    return appeals
      .filter((a) => a.studentCode === studentCode && Boolean(myParticipationByEventId[a.eventId]))
      .sort((a, b) => {
        const da = toDateObject(a.createdAt)?.getTime() || 0;
        const db = toDateObject(b.createdAt)?.getTime() || 0;
        if (db !== da) return db - da;
        return b.attemptNumber - a.attemptNumber;
      });
  }, [appeals, studentCode, myParticipationByEventId]);

  const myAppealsByEventId = useMemo(() => {
    const map: Record<string, AppealDoc[]> = {};
    myAppeals.forEach((a) => {
      if (!map[a.eventId]) map[a.eventId] = [];
      map[a.eventId].push(a);
    });
    return map;
  }, [myAppeals]);

  const semesterAppeals = useMemo(
    () =>
      myAppeals.filter((a) => !selectedSemesterId || a.semesterId === selectedSemesterId),
    [myAppeals, selectedSemesterId]
  );

  const notifSyncBucket = Math.floor(serverNow.getTime() / 5000);

  useEffect(() => {
    if (!studentCode) return;
    setWebNotifications((prev) => {
      const existingKeys = new Set(prev.map((item) => item.key));
      const appealCandidates = collectAppealNotificationCandidates({
        appeals: myAppeals,
        eventsById,
        alreadyNotifiedKeys: existingKeys,
        now: serverNow,
      });
      const synced = syncStudentWebNotifications({
        studentCode,
        events,
        myParticipations,
        currentSemesterId: selectedSemesterId,
        existingItems: prev,
        now: serverNow,
        extraCandidates: appealCandidates,
      });
      if (synced.hasNewItems || synced.items !== prev) {
        return synced.items;
      }
      return prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentCode, events, eventsById, myParticipations, myAppeals, selectedSemesterId, notifSyncBucket]);

  const unreadNotifications = useMemo(
    () => webNotifications.filter((item) => !item.isRead),
    [webNotifications]
  );
  const hasUnreadNotifications = unreadNotifications.length > 0;

  useEffect(() => {
    if (!studentCode) return;

    const unreadKeySet = new Set(unreadNotifications.map((item) => item.key));
    const unseenUnread = unreadNotifications.filter(
      (item) => !shownBannerKeysRef.current.has(item.key)
    );

    if (unseenUnread.length > 0) {
      unseenUnread.forEach((item) => shownBannerKeysRef.current.add(item.key));
    }

    setFloatingBanners((prev) => {
      const stillUnread = prev.filter((item) => unreadKeySet.has(item.key));
      return enqueueFloatingBanners(stillUnread, unseenUnread);
    });
  }, [studentCode, unreadNotifications]);

  const handleDismissFloatingBanner = useCallback((targetKey: string) => {
    setFloatingBanners((prev) => removeFloatingBannerByKey(prev, targetKey));
  }, []);

  const handleMarkAllNotificationsRead = () => {
    if (!studentCode) return;
    setWebNotifications((prev) => markAllStudentWebNotificationsRead(studentCode, prev));
    setFloatingBanners([]);
  };

  useEffect(() => {
    if (activeTab === 'notifications' && hasUnreadNotifications && studentCode) {
      setWebNotifications((prev) => markAllStudentWebNotificationsRead(studentCode, prev));
      setFloatingBanners([]);
    }
  }, [activeTab, hasUnreadNotifications, studentCode]);

  const semesterEvents = useMemo(
    () => events.filter((e) => !selectedSemesterId || e.semesterId === selectedSemesterId),
    [events, selectedSemesterId]
  );

  const filteredEvents = useMemo(() => {
    return semesterEvents
      .filter((e) => {
        const effStatus = getEffectiveEventStatus(e, serverNow);
        if (statusFilter === 'all') return true;
        if (statusFilter === 'upcoming') {
          return effStatus === 'upcoming' || effStatus === 'ongoing';
        }
        return effStatus === 'reviewing' || effStatus === 'finalized';
      })
      .sort((a, b) => {
        const da = toDateObject(a.eventDate)?.getTime() || 0;
        const db = toDateObject(b.eventDate)?.getTime() || 0;
        return db - da;
      });
  }, [semesterEvents, statusFilter, serverNow]);

  // Danh sách sự kiện cho khu vực đăng ký (gom các buổi cùng groupId thành 1 thẻ duy nhất)
  const groupedEventItems = useMemo(() => {
    return groupEventsByGroupId(semesterEvents, serverNow).filter((item) => {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'upcoming') {
        return item.aggregatedStatus === 'upcoming' || item.aggregatedStatus === 'ongoing';
      }
      return item.aggregatedStatus === 'reviewing' || item.aggregatedStatus === 'finalized';
    });
  }, [semesterEvents, statusFilter, serverNow]);

  // Các buổi thuộc sự kiện nhiều buổi mà sinh viên đã đăng ký (KHÔNG gom nhóm — tách độc lập để điểm danh)
  const registeredMultiSessions = useMemo(() => {
    return filteredEvents
      .filter((e) => isGroupedEvent(e) && Boolean(myParticipationByEventId[e.id]))
      .sort((a, b) => {
        const da = toDateObject(a.eventDate)?.getTime() || 0;
        const db = toDateObject(b.eventDate)?.getTime() || 0;
        if (da !== db) return da - db;
        return (a.sessionOrder || 0) - (b.sessionOrder || 0);
      });
  }, [filteredEvents, myParticipationByEventId]);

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
      .filter((p) => {
        if (p.semesterId !== selectedSemesterId) return false;
        const evt = eventsById[p.eventId];
        if (!evt) return false;
        const summary = getParticipationResultSummary(p, evt.points);
        return summary.earnedPoints > 0;
      })
      .map((p) => {
        const event = eventsById[p.eventId];
        const summary = getParticipationResultSummary(p, event.points);
        return {
          participation: p,
          event,
          earnedPoints: summary.earnedPoints,
          resultText: summary.resultLabel,
        };
      })
      .sort((a, b) => {
        const da = toDateObject(a.event.eventDate)?.getTime() || 0;
        const db = toDateObject(b.event.eventDate)?.getTime() || 0;
        return db - da;
      });
  }, [myParticipations, eventsById, selectedSemesterId]);

  if (!currentUser) return null;

  const currentSemesterName =
    semesters.find((s) => s.id === selectedSemesterId)?.name || 'Học kỳ hiện tại';

  const renderPersonalParticipationState = (evt: EventDoc) => {
    const myPart = myParticipationByEventId[evt.id];
    const effectiveStatus = getEffectiveEventStatus(evt, serverNow);
    const isEnded = effectiveStatus === 'finalized' || effectiveStatus === 'reviewing';

    if (myPart) {
      const summary = getParticipationResultSummary(myPart, evt.points);
      if (summary.earnedPoints > 0) {
        return {
          label: `${summary.resultLabel} · +${formatPoints(summary.earnedPoints)} điểm`,
          toneClass: 'text-[#15803D] font-semibold',
          icon: <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />,
        };
      }

      const hasPendingReview =
        myPart.checkInStatus === 'pending_review' ||
        myPart.checkOutStatus === 'pending_review' ||
        myPart.status === 'pending_review';

      if (hasPendingReview) {
        return {
          label: 'Đã gửi ảnh · Đang chờ duyệt',
          toneClass: 'text-[#B45309] font-semibold',
          icon: <Clock className="w-4 h-4 text-[#B45309] shrink-0" />,
        };
      }

      if (myPart.checkInStatus === 'rejected' || myPart.checkOutStatus === 'rejected') {
        return {
          label: 'Ảnh bị từ chối · Cần chụp lại',
          toneClass: 'text-[#DC2626] font-semibold',
          icon: <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" />,
        };
      }

      return {
        label: 'Đã đăng ký tham gia',
        toneClass: 'text-[#15803D] font-semibold',
        icon: <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />,
      };
    }

    if (isEnded) {
      return {
        label: 'Không tham gia',
        toneClass: 'text-[#78716C] font-medium',
        icon: <XCircle className="w-4 h-4 text-[#A8A29E] shrink-0" />,
      };
    }

    return {
      label: 'Chưa đăng ký',
      toneClass: 'text-[#9A3412] font-medium',
      icon: <Calendar className="w-4 h-4 text-[#9A3412] shrink-0" />,
    };
  };

  const openSubmitAppealModal = (evt: EventDoc, attemptNumber: 1 | 2) => {
    const myPart = myParticipationByEventId[evt.id];
    if (!myPart) return;
    const appealEval = evaluateStudentEventAppealState({
      event: evt,
      participation: myPart,
      eventAppeals: myAppealsByEventId[evt.id] || [],
      now: serverNow,
    });
    setAppealModalState({
      mode: 'submit',
      event: evt,
      participation: myPart,
      attemptNumber,
      attempt1Appeal: appealEval.attempt1Appeal,
      deadline: appealEval.deadline,
    });
  };

  const openViewAppealModal = (evt: EventDoc, appeal: AppealDoc) => {
    const myPart = myParticipationByEventId[evt.id];
    if (!myPart) return;
    const appealEval = evaluateStudentEventAppealState({
      event: evt,
      participation: myPart,
      eventAppeals: myAppealsByEventId[evt.id] || [],
      now: serverNow,
    });
    setAppealModalState({
      mode: 'view',
      event: evt,
      participation: myPart,
      appeal,
      attempt1Appeal: appealEval.attempt1Appeal,
      canResubmitAttempt2: appealEval.actionState === 'can_submit_2',
      deadline: appealEval.deadline,
    });
  };

  const renderCardAppealBar = (evt: EventDoc) => {
    const myPart = myParticipationByEventId[evt.id];
    if (!myPart) return null;

    const appealEval = evaluateStudentEventAppealState({
      event: evt,
      participation: myPart,
      eventAppeals: myAppealsByEventId[evt.id] || [],
      now: serverNow,
    });

    if (appealEval.actionState === 'hidden') return null;

    return (
      <div className="px-4 py-2.5 bg-[#FAF7F5]/80 border-t border-[#EFE6E0] flex flex-wrap items-center justify-between gap-2 text-xs">
        {appealEval.actionState === 'can_submit_1' && (
          <>
            <span className="font-mono text-[11px] text-[#9A3412]">
              Hạn phúc khảo: {formatShortDeadlineVN(appealEval.deadline)}
            </span>
            <button
              type="button"
              onClick={() => openSubmitAppealModal(evt, 1)}
              className="min-h-[34px] px-3 py-1 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Phúc khảo
            </button>
          </>
        )}

        {appealEval.actionState === 'pending' && appealEval.latestAppeal && (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#B45309]">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Đang phúc khảo (Lần {appealEval.latestAppeal.attemptNumber}/2)</span>
            </span>
            <button
              type="button"
              onClick={() => openViewAppealModal(evt, appealEval.latestAppeal!)}
              className="min-h-[34px] px-3 py-1 bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#B45309] border border-[#FDE68A] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Xem đơn
            </button>
          </>
        )}

        {appealEval.actionState === 'approved' && appealEval.latestAppeal && (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#15803D]">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Đã chấp nhận</span>
            </span>
            <button
              type="button"
              onClick={() => openViewAppealModal(evt, appealEval.latestAppeal!)}
              className="min-h-[34px] px-3 py-1 bg-[#DCFCE7] hover:bg-[#BBF7D0] text-[#15803D] border border-[#BBF7D0] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Xem đơn
            </button>
          </>
        )}

        {appealEval.actionState === 'can_submit_2' && appealEval.latestAppeal && (
          <>
            <span className="font-mono text-[11px] text-[#DC2626]">
              Từ chối Lần 1 · Hạn: {formatShortDeadlineVN(appealEval.deadline)}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openViewAppealModal(evt, appealEval.latestAppeal!)}
                className="min-h-[34px] px-2.5 py-1 bg-[#FFFFFF] hover:bg-[#FAF7F5] text-[#57534E] border border-[#E7E5E4] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                Xem
              </button>
              <button
                type="button"
                onClick={() => openSubmitAppealModal(evt, 2)}
                className="min-h-[34px] px-3 py-1 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                Phúc khảo lại (Lần 2)
              </button>
            </div>
          </>
        )}

        {appealEval.actionState === 'rejected_final' && appealEval.latestAppeal && (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#DC2626]">
              <XCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Đã từ chối</span>
            </span>
            <button
              type="button"
              onClick={() => openViewAppealModal(evt, appealEval.latestAppeal!)}
              className="min-h-[34px] px-3 py-1 bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Xem đơn
            </button>
          </>
        )}
      </div>
    );
  };

  const handleRegisterSelectedEvent = async (eventId: string) => {
    setRegisterError(null);
    setRegisterSuccess(null);
    setRegisteringEventId(eventId);
    try {
      await registerForEvent(eventId);
      setRegisterSuccess('Đã đăng ký tham gia sự kiện thành công!');
    } catch (err: unknown) {
      setRegisterError(formatUserFacingErrorMessage(err));
    } finally {
      setRegisteringEventId(null);
    }
  };

  const handleToggleGroupSession = (groupId: string, eventId: string) => {
    if (myParticipationByEventId[eventId]) return;
    setGroupFeedbackByGroupId((prev) => {
      if (!prev[groupId]) return prev;
      const next = { ...prev };
      delete next[groupId];
      return next;
    });
    setSelectedSessionIdsByGroup((prev) => {
      const current = prev[groupId] || [];
      const exists = current.includes(eventId);
      const updated = exists ? current.filter((id) => id !== eventId) : [...current, eventId];
      return { ...prev, [groupId]: updated };
    });
  };

  const handleRegisterGroupSessions = async (groupId: string, sessions: EventDoc[]) => {
    const selectedIds = (selectedSessionIdsByGroup[groupId] || []).filter(
      (id) => sessions.some((s) => s.id === id) && !myParticipationByEventId[id]
    );
    if (selectedIds.length === 0) return;

    setRegisteringGroupId(groupId);
    setGroupFeedbackByGroupId((prev) => {
      const next = { ...prev };
      delete next[groupId];
      return next;
    });

    try {
      const { registeredCount } = await registerForEvents(selectedIds);
      setSelectedSessionIdsByGroup((prev) => ({ ...prev, [groupId]: [] }));
      setGroupFeedbackByGroupId((prev) => ({
        ...prev,
        [groupId]: {
          type: 'success',
          text: registeredCount > 0 ? `Đã đăng ký ${registeredCount} buổi` : 'Đã đăng ký',
        },
      }));
    } catch (err: unknown) {
      setGroupFeedbackByGroupId((prev) => ({
        ...prev,
        [groupId]: {
          type: 'error',
          text: formatUserFacingErrorMessage(err),
        },
      }));
    } finally {
      setRegisteringGroupId(null);
    }
  };

  const handleConfirmMilestonePhoto = async (
    eventId: string,
    milestone: 'checkin' | 'checkout',
    captured: CapturedWatermarkPhoto
  ) => {
    setRegisterError(null);
    setRegisterSuccess(null);
    setSubmittingPhoto(true);
    try {
      await submitStudentMilestonePhoto({
        eventId,
        milestone,
        blob: captured.blob,
        dataUrl: captured.dataUrl,
      });
      setRegisterSuccess(
        milestone === 'checkin'
          ? 'Đã gửi ảnh Check-in thành công (trạng thái: Chờ duyệt)!'
          : 'Đã gửi ảnh Check-out thành công (trạng thái: Chờ duyệt)!'
      );
      setCameraModalState(null);
    } finally {
      setSubmittingPhoto(false);
    }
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
      if (studentCode) {
        setWebNotifications((prev) =>
          removeDefaultPasswordReminderNotification(studentCode, prev)
        );
      }
      setPwSuccess('Đổi mật khẩu thành công!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err: unknown) {
      setPwError(formatUserFacingErrorMessage(err));
    } finally {
      setPwChanging(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F5] pb-24 flex flex-col">
      {/* Sticky Top App Bar */}
      <header className="sticky top-0 z-30 h-14 bg-scarlet-header text-white shadow-sm px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-white/95 p-1 flex items-center justify-center shrink-0 shadow-xs">
            <img
              src="/assets/aistudio/logo_h_c_vi_n_c502f5c5.png"
              alt="Logo Học viện Kỹ thuật Mật mã"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="truncate">
            <span className="text-sm font-bold text-white tracking-tight">
              Hệ thống sự kiện - KMA
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {currentUser.role === 'admin' && (
            <button
              type="button"
              onClick={() => setViewMode('admin')}
              className="min-h-[36px] px-3 py-1.5 btn-header-glass text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Quay lại Admin</span>
            </button>
          )}
          <span className="font-mono text-xs font-semibold text-white hidden sm:inline">
            {currentUser.studentCode}
          </span>
        </div>
      </header>

      {/* Banner thông báo nổi tự ẩn sau 5 giây (tạm dừng khi di chuột/chạm giữ, không đánh dấu đã đọc) */}
      {activeTab !== 'notifications' && (
        <StudentNotificationBanners
          banners={floatingBanners}
          onDismissBanner={handleDismissFloatingBanner}
        />
      )}

      {/* Main Content Container */}
      <main className="max-w-3xl w-full mx-auto px-4 pt-4 flex-1">
        {/* TAB 1: SỰ KIỆN */}
        {activeTab === 'events' && (
          <div className="space-y-4">
            <div className="bg-[#FFFFFF] border border-[#EFE6E0] shadow-xs rounded-2xl p-4 space-y-3">
              <div>
                <label
                  htmlFor="student-semester-select"
                  className="block text-xs font-semibold text-[#78716C] mb-1.5"
                >
                  Học kỳ
                </label>
                <select
                  id="student-semester-select"
                  value={selectedSemesterId}
                  onChange={(e) => setSelectedSemesterId(e.target.value)}
                  className="w-full h-11 px-3 text-sm font-medium bg-[#FFFFFF] border border-[#E7E5E4] rounded-xl text-[#1C1917] focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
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
                className="grid grid-cols-3 gap-1 p-1 bg-[#F5EFEA] border border-[#EFE6E0] rounded-xl"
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
                        ? 'bg-[#DC2626] text-white shadow-xs'
                        : 'text-[#57534E] hover:bg-[#FFF7ED] hover:text-[#9A3412]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

            </div>

            {/* Khu vực các buổi đã đăng ký (tách độc lập để Check-in/Check-out & xem điểm) */}
            {registeredMultiSessions.length > 0 && (
              <section aria-label="Buổi đã đăng ký" className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-[#9A3412]">
                    Đã đăng ký ({registeredMultiSessions.length})
                  </h2>
                </div>
                <div className="space-y-2.5">
                  {registeredMultiSessions.map((evt) => {
                    const effectiveStatus = getEffectiveEventStatus(evt, serverNow);
                    const statusMeta = EVENT_STATUS_LABELS[effectiveStatus];
                    const personalState = renderPersonalParticipationState(evt);
                    const myPart = myParticipationByEventId[evt.id];
                    const studentMaxPoints = getEffectiveEventPointsForParticipation(
                      myPart,
                      evt.points
                    );

                    return (
                      <div
                        key={`reg_${evt.id}`}
                        className="bg-[#FFFFFF] border border-[#FECACA] shadow-xs rounded-2xl overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setRegisterError(null);
                            setRegisterSuccess(null);
                            setSelectedEvent(evt);
                          }}
                          className="w-full text-left hover:bg-[#FAF7F5]/80 p-4 transition-colors cursor-pointer block"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <h3 className="text-sm font-bold text-[#1C1917] leading-snug">
                              {evt.title}
                            </h3>
                            <span className="tabular-nums text-xs font-bold text-[#15803D] shrink-0">
                              +{formatPoints(studentMaxPoints)} điểm
                            </span>
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#78716C]">
                            <span className="font-mono tabular-nums">
                              {formatDateVN(evt.eventDate, true)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-semibold ${statusMeta.colorClass}`}>
                              {statusMeta.text}
                            </span>
                          </div>

                          <div className="mt-2.5 pt-2.5 border-t border-[#EFE6E0] flex items-center justify-between text-xs">
                            <div className="flex items-center gap-1.5">
                              {personalState.icon}
                              <span className={personalState.toneClass}>{personalState.label}</span>
                            </div>
                            <span className="text-[#DC2626] flex items-center gap-0.5 font-semibold">
                              <span>Điểm danh</span>
                              <ChevronRight className="w-4 h-4" />
                            </span>
                          </div>
                        </button>
                        {renderCardAppealBar(evt)}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {groupedEventItems.length === 0 ? (
              <div className="bg-[#FFFFFF] border border-[#EFE6E0] shadow-xs rounded-2xl p-8 text-center">
                <Calendar className="w-8 h-8 text-[#78716C] mx-auto mb-2" />
                <p className="text-sm font-semibold text-[#1C1917]">
                  Không có sự kiện nào phù hợp
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {groupedEventItems.map((item) => {
                  // Sự kiện 1 buổi giữ nguyên 100% giao diện & luồng cũ
                  if (!item.isMultiSession || !item.groupId) {
                    const evt = item.primaryEvent;
                    const effectiveStatus = getEffectiveEventStatus(evt, serverNow);
                    const statusMeta = EVENT_STATUS_LABELS[effectiveStatus];
                    const personalState = renderPersonalParticipationState(evt);
                    const myPart = myParticipationByEventId[evt.id];
                    const studentMaxPoints = getEffectiveEventPointsForParticipation(
                      myPart,
                      evt.points
                    );

                    return (
                      <div
                        key={evt.id}
                        className="bg-[#FFFFFF] border border-[#EFE6E0] shadow-xs rounded-2xl overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setRegisterError(null);
                            setRegisterSuccess(null);
                            setSelectedEvent(evt);
                          }}
                          className="w-full text-left hover:bg-[#FAF7F5]/80 p-4 transition-colors cursor-pointer block"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <h2 className="text-base font-bold text-[#1C1917] leading-snug">
                              {evt.title}
                            </h2>
                            <span className="tabular-nums text-sm font-bold text-[#15803D] shrink-0">
                              +{formatPoints(studentMaxPoints)} điểm
                            </span>
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#78716C]">
                            <span className="font-mono tabular-nums">
                              {formatDateVN(evt.eventDate, true)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-semibold ${statusMeta.colorClass}`}>
                              {statusMeta.text}
                            </span>
                          </div>

                          <div className="mt-3 pt-3 border-t border-[#EFE6E0] flex items-center justify-between text-xs">
                            <div className="flex items-center gap-1.5">
                              {personalState.icon}
                              <span className={personalState.toneClass}>{personalState.label}</span>
                            </div>
                            <span className="text-[#78716C] flex items-center gap-0.5 font-medium">
                              <span>Chi tiết</span>
                              <ChevronRight className="w-4 h-4" />
                            </span>
                          </div>
                        </button>
                        {renderCardAppealBar(evt)}
                      </div>
                    );
                  }

                  // Sự kiện nhiều buổi: gom thành 1 thẻ đăng ký duy nhất
                  const groupId = item.groupId;
                  const primaryEvt = item.primaryEvent;
                  const statusMeta = EVENT_STATUS_LABELS[item.aggregatedStatus];
                  const regWindow = evaluateEventRegistrationWindow(primaryEvt, serverNow);
                  const registeredCount = item.sessions.filter(
                    (s) => Boolean(myParticipationByEventId[s.id])
                  ).length;
                  const allRegistered = registeredCount === item.sessions.length;
                  const selectedIds = (selectedSessionIdsByGroup[groupId] || []).filter(
                    (id) =>
                      item.sessions.some((s) => s.id === id) && !myParticipationByEventId[id]
                  );
                  const isSubmittingGroup = registeringGroupId === groupId;
                  const feedback = groupFeedbackByGroupId[groupId];

                  return (
                    <article
                      key={groupId}
                      className="bg-[#FFFFFF] border border-[#EFE6E0] shadow-xs rounded-2xl p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFF7ED] text-[#9A3412] border border-[#FED7AA] text-[11px] font-bold">
                              <Layers className="w-3 h-3" />
                              {item.sessions.length} buổi
                            </span>
                            <span className={`text-xs font-semibold ${statusMeta.colorClass}`}>
                              {statusMeta.text}
                            </span>
                          </div>
                          <h2 className="text-base font-bold text-[#1C1917] leading-snug">
                            {item.displayTitle}
                          </h2>
                        </div>
                        <span className="tabular-nums text-sm font-bold text-[#15803D] shrink-0">
                          +{formatPoints(primaryEvt.points)} điểm/buổi
                        </span>
                      </div>

                      {primaryEvt.description && (
                        <p className="text-xs text-[#57534E] leading-relaxed line-clamp-2">
                          {primaryEvt.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span
                          className={
                            regWindow.isOpen
                              ? 'text-[#15803D] font-semibold'
                              : 'text-[#DC2626] font-semibold'
                          }
                        >
                          {regWindow.isOpen ? 'Đang mở đăng ký' : 'Đã đóng đăng ký'}
                        </span>
                        {regWindow.detail && (
                          <>
                            <span className="text-[#78716C]" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono text-[11px] text-[#78716C]">
                              {regWindow.detail}
                            </span>
                          </>
                        )}
                      </div>

                      {/* Danh sách các buổi có checkbox chọn đăng ký */}
                      <div className="space-y-1.5">
                        {item.sessions.map((session) => {
                          const isReg = Boolean(myParticipationByEventId[session.id]);
                          const isChecked = isReg || selectedIds.includes(session.id);
                          const isDisabled = isReg || !regWindow.isOpen || isSubmittingGroup;
                          const sessionLabel = getSessionDisplayLabel(session);

                          return (
                            <label
                              key={session.id}
                              className={`min-h-[44px] px-3 py-2 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                                isReg
                                  ? 'bg-[#F0FDF4] border-[#BBF7D0] cursor-default'
                                  : isChecked
                                  ? 'bg-[#FEF2F2] border-[#FECACA] cursor-pointer'
                                  : isDisabled
                                  ? 'bg-[#FAF7F5] border-[#EFE6E0] opacity-70 cursor-not-allowed'
                                  : 'bg-[#FAF7F5] border-[#EFE6E0] hover:border-[#DC2626]/40 cursor-pointer'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  disabled={isDisabled}
                                  onChange={() => handleToggleGroupSession(groupId, session.id)}
                                  aria-label={`Chọn buổi ${sessionLabel} - ${item.displayTitle}`}
                                  className="w-4 h-4 rounded accent-[#DC2626] shrink-0 disabled:cursor-not-allowed"
                                />
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-[#1C1917] truncate">
                                    {sessionLabel}
                                  </div>
                                  <div className="text-[11px] font-mono tabular-nums text-[#78716C]">
                                    {formatDateVN(session.eventDate, true)}
                                  </div>
                                </div>
                              </div>

                              {isReg && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] text-[11px] font-bold shrink-0">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Đã đăng ký
                                </span>
                              )}
                            </label>
                          );
                        })}
                      </div>

                      {feedback && (
                        <div
                          role={feedback.type === 'error' ? 'alert' : 'status'}
                          className={`rounded-xl px-3 py-2 text-xs font-medium flex items-center gap-1.5 ${
                            feedback.type === 'error'
                              ? 'bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626]'
                              : 'bg-[#DCFCE7] border border-[#BBF7D0] text-[#15803D]'
                          }`}
                        >
                          {feedback.type === 'error' ? (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{feedback.text}</span>
                        </div>
                      )}

                      <div className="pt-2 border-t border-[#EFE6E0] flex items-center justify-between gap-3">
                        <span className="text-xs text-[#78716C] tabular-nums">
                          {registeredCount}/{item.sessions.length} buổi đã đăng ký
                        </span>

                        {allRegistered ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#15803D]">
                            <CheckCircle2 className="w-4 h-4" />
                            Đã đăng ký đủ
                          </span>
                        ) : regWindow.isOpen ? (
                          <button
                            type="button"
                            disabled={selectedIds.length === 0 || isSubmittingGroup}
                            onClick={() => handleRegisterGroupSessions(groupId, item.sessions)}
                            className="min-h-[40px] px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {isSubmittingGroup
                              ? 'Đang xử lý...'
                              : registeredCount > 0
                              ? 'Đăng ký thêm'
                              : 'Đăng ký'}
                          </button>
                        ) : (
                          <span className="text-xs font-semibold text-[#78716C]">
                            Đã đóng đăng ký
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Đơn phúc khảo đã gửi trong học kỳ */}
            {semesterAppeals.length > 0 && (
              <section
                aria-label="Đơn phúc khảo"
                className="bg-[#FFFFFF] border border-[#EFE6E0] shadow-xs rounded-2xl overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-[#EFE6E0] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#DC2626]" />
                    <h2 className="text-sm font-bold text-[#1C1917]">Đơn phúc khảo</h2>
                  </div>
                  <span className="text-xs text-[#78716C] tabular-nums">
                    {semesterAppeals.length} đơn
                  </span>
                </div>
                <div className="divide-y divide-[#EFE6E0]">
                  {semesterAppeals.map((appeal) => {
                    const evt = eventsById[appeal.eventId];
                    const statusBadgeClass =
                      appeal.status === 'approved'
                        ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
                        : appeal.status === 'rejected'
                        ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                        : 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]';

                    return (
                      <button
                        key={appeal.id}
                        type="button"
                        onClick={() => evt && openViewAppealModal(evt, appeal)}
                        className="w-full text-left px-4 py-3 hover:bg-[#FAF7F5] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#1C1917] truncate">
                            {evt?.title || appeal.eventTitle}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
                            <span>Lần {appeal.attemptNumber}/2</span>
                            {appeal.adminResponse && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate max-w-[200px] sm:max-w-[320px]">
                                  {appeal.adminResponse}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold shrink-0 ${statusBadgeClass}`}
                        >
                          {APPEAL_STATUS_LABELS[appeal.status]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 2: ĐIỂM RÈN LUYỆN */}
        {activeTab === 'points' && (
          <div className="space-y-4">
            <div className="bg-[#FFFFFF] border border-[#EFE6E0] shadow-xs rounded-2xl p-4">
              <label
                htmlFor="points-semester-select"
                className="block text-xs font-semibold text-[#78716C] mb-1.5"
              >
                Học kỳ tra cứu
              </label>
              <select
                id="points-semester-select"
                value={selectedSemesterId}
                onChange={(e) => setSelectedSemesterId(e.target.value)}
                className="w-full h-11 px-3 text-sm font-medium bg-[#FFFFFF] border border-[#E7E5E4] rounded-xl text-[#1C1917] focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
              >
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.isCurrent ? '(Học kỳ hiện tại)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-scarlet-header text-white rounded-2xl p-6 shadow-xs">
              <div className="text-xs font-medium text-white/90">
                Tổng điểm rèn luyện sự kiện ({currentSemesterName})
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-4xl font-bold tabular-nums tracking-tight">
                  {formatPoints(totalApprovedPoints)}
                </span>
                <span className="text-sm text-white/90 font-medium">điểm được duyệt</span>
              </div>
              <div className="mt-3 pt-3 border-t border-white/20 flex items-center justify-between text-xs text-white/90">
                <span>Số sự kiện đã được ghi nhận điểm:</span>
                <span className="tabular-nums font-bold text-white">
                  {completedHistory.length} sự kiện
                </span>
              </div>
            </div>

            <div className="bg-[#FFFFFF] border border-[#EFE6E0] shadow-xs rounded-2xl overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[#EFE6E0] flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#1C1917]">
                  Lịch sử sự kiện đã ghi nhận điểm
                </h2>
                <span className="text-xs text-[#78716C] tabular-nums">
                  {completedHistory.length} bản ghi
                </span>
              </div>

              {completedHistory.length === 0 ? (
                <div className="p-8 text-center">
                  <Award className="w-8 h-8 text-[#78716C] mx-auto mb-2" />
                  <p className="text-sm font-semibold text-[#1C1917]">
                    Chưa có điểm sự kiện nào trong học kỳ này
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#EFE6E0]">
                  {completedHistory.map(({ participation, event, earnedPoints, resultText }) => (
                    <button
                      key={participation.id}
                      type="button"
                      onClick={() => setSelectedEvent(event)}
                      className="w-full text-left px-4 py-3.5 hover:bg-[#FAF7F5] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#1C1917] truncate">
                          {event.title}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
                          <span className="font-mono tabular-nums">
                            {formatDateVN(event.eventDate)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#15803D]">{resultText}</span>
                          {participation.note && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{participation.note}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="tabular-nums text-sm font-bold text-[#15803D] shrink-0">
                        +{formatPoints(earnedPoints)} điểm
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Mục theo dõi Đơn phúc khảo trong Tab Điểm rèn luyện */}
            {semesterAppeals.length > 0 && (
              <div className="bg-[#FFFFFF] border border-[#EFE6E0] shadow-xs rounded-2xl overflow-hidden">
                <div className="px-4 py-3.5 border-b border-[#EFE6E0] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#DC2626]" />
                    <h2 className="text-sm font-bold text-[#1C1917]">Đơn phúc khảo</h2>
                  </div>
                  <span className="text-xs text-[#78716C] tabular-nums">
                    {semesterAppeals.length} đơn
                  </span>
                </div>
                <div className="divide-y divide-[#EFE6E0]">
                  {semesterAppeals.map((appeal) => {
                    const evt = eventsById[appeal.eventId];
                    const statusBadgeClass =
                      appeal.status === 'approved'
                        ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
                        : appeal.status === 'rejected'
                        ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                        : 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]';

                    return (
                      <button
                        key={`pts_appeal_${appeal.id}`}
                        type="button"
                        onClick={() => evt && openViewAppealModal(evt, appeal)}
                        className="w-full text-left px-4 py-3.5 hover:bg-[#FAF7F5] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#1C1917] truncate">
                            {evt?.title || appeal.eventTitle}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
                            <span>Lần {appeal.attemptNumber}/2</span>
                            {appeal.adminResponse && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate max-w-[200px] sm:max-w-[320px]">
                                  {appeal.adminResponse}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold shrink-0 ${statusBadgeClass}`}
                        >
                          {APPEAL_STATUS_LABELS[appeal.status]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: THÔNG BÁO (CHỈ XEM) */}
        {activeTab === 'notifications' && (
          <div className="space-y-4">
            <div className="bg-[#FFFFFF] border border-[#EFE6E0] shadow-xs rounded-2xl overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[#EFE6E0] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#DC2626]" />
                  <h2 className="text-sm font-bold text-[#1C1917]">Thông báo</h2>
                </div>
                {hasUnreadNotifications && (
                  <button
                    type="button"
                    onClick={handleMarkAllNotificationsRead}
                    className="h-8 px-3 text-xs font-semibold bg-[#FFF7ED] hover:bg-[#FFEDD5] text-[#9A3412] border border-[#FED7AA] rounded-lg transition-colors cursor-pointer"
                  >
                    Đã đọc
                  </button>
                )}
              </div>

              {webNotifications.length === 0 ? (
                <div className="p-10 text-center">
                  <Bell className="w-8 h-8 text-[#78716C] mx-auto mb-2" />
                  <p className="text-sm font-semibold text-[#1C1917]">Chưa có thông báo</p>
                </div>
              ) : (
                <ul className="divide-y divide-[#EFE6E0]">
                  {webNotifications.map((item) => (
                    <li key={item.key} className="px-4 py-3.5 bg-[#FFFFFF]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="text-sm font-semibold text-[#1C1917] leading-snug">
                          {item.title}
                        </div>
                        <span className="font-mono text-[11px] text-[#78716C] shrink-0 tabular-nums">
                          {formatDateVN(item.createdAt, true)}
                        </span>
                      </div>
                      <p className="text-xs text-[#78716C] mt-1 leading-snug">{item.body}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: CÁ NHÂN */}
        {activeTab === 'profile' && (
          <div className="space-y-4">
            {/* Thông tin sinh viên (Chỉ đọc) */}
            <div className="bg-[#FFFFFF] border border-[#EFE6E0] shadow-xs rounded-2xl p-5">
              <div className="flex items-center gap-3.5 pb-4 border-b border-[#EFE6E0]">
                <div className="w-12 h-12 rounded-2xl bg-[#DC2626] text-white flex items-center justify-center font-bold text-base shrink-0">
                  {currentUser.fullName.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#1C1917] truncate">
                    {currentUser.fullName}
                  </h2>
                  <p className="text-xs font-mono text-[#78716C] truncate">
                    {currentUser.email}
                  </p>
                </div>
              </div>

              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex items-center justify-between py-1.5 border-b border-[#EFE6E0]">
                  <dt className="text-[#78716C] text-xs">Họ và tên</dt>
                  <dd className="font-semibold text-[#1C1917]">{currentUser.fullName}</dd>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-[#EFE6E0]">
                  <dt className="text-[#78716C] text-xs">Mã sinh viên</dt>
                  <dd className="font-mono font-bold text-[#1C1917]">
                    {currentUser.studentCode}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-[#EFE6E0]">
                  <dt className="text-[#78716C] text-xs">Lớp quản lý</dt>
                  <dd className="font-mono font-semibold text-[#1C1917]">
                    {currentUser.className}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1">
                  <dt className="text-[#78716C] text-xs">Vai trò hệ thống</dt>
                  <dd className="font-medium text-[#1C1917]">
                    {currentUser.role === 'admin' ? 'Quản trị viên (Admin)' : 'Sinh viên'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Đổi mật khẩu trực tiếp trên web */}
            <div className="bg-[#FFFFFF] border border-[#EFE6E0] shadow-xs rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#78716C]" />
                <h3 className="text-sm font-bold text-[#1C1917]">
                  Đổi mật khẩu trực tiếp trên web
                </h3>
              </div>

              {pwError && (
                <div
                  role="alert"
                  className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3 flex items-start gap-2 text-[#DC2626] text-xs"
                >
                  <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <span>{pwError}</span>
                </div>
              )}

              {pwSuccess && (
                <div
                  role="status"
                  className="bg-[#DCFCE7] border border-[#BBF7D0] rounded-xl p-3 flex items-start gap-2 text-[#15803D] text-xs font-medium"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                  <span>{pwSuccess}</span>
                </div>
              )}

              <form onSubmit={handleChangePasswordSubmit} noValidate className="space-y-3.5">
                <div>
                  <label
                    htmlFor="profile-current-pw"
                    className="block text-xs font-semibold text-[#1C1917] mb-1"
                  >
                    Mật khẩu hiện tại <span className="text-[#DC2626]">*</span>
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
                      className="w-full h-11 pl-3.5 pr-11 text-sm bg-[#FFFFFF] border border-[#E7E5E4] text-[#1C1917] rounded-xl focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPw((prev) => !prev)}
                      aria-label={showCurrentPw ? 'Ẩn mật khẩu hiện tại' : 'Hiện mật khẩu hiện tại'}
                      className="min-h-[44px] min-w-[44px] absolute right-0 top-0 flex items-center justify-center text-[#78716C] hover:text-[#1C1917] cursor-pointer"
                    >
                      {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-new-pw"
                    className="block text-xs font-semibold text-[#1C1917] mb-1"
                  >
                    Mật khẩu mới (tối thiểu 6 ký tự) <span className="text-[#DC2626]">*</span>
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
                      className="w-full h-11 pl-3.5 pr-11 text-sm bg-[#FFFFFF] border border-[#E7E5E4] text-[#1C1917] rounded-xl focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw((prev) => !prev)}
                      aria-label={showNewPw ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
                      className="min-h-[44px] min-w-[44px] absolute right-0 top-0 flex items-center justify-center text-[#78716C] hover:text-[#1C1917] cursor-pointer"
                    >
                      {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-confirm-new-pw"
                    className="block text-xs font-semibold text-[#1C1917] mb-1"
                  >
                    Xác nhận mật khẩu mới <span className="text-[#DC2626]">*</span>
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
                      className="w-full h-11 pl-3.5 pr-11 text-sm bg-[#FFFFFF] border border-[#E7E5E4] text-[#1C1917] rounded-xl focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmNewPw((prev) => !prev)}
                      aria-label={
                        showConfirmNewPw
                          ? 'Ẩn xác nhận mật khẩu mới'
                          : 'Hiện xác nhận mật khẩu mới'
                      }
                      className="min-h-[44px] min-w-[44px] absolute right-0 top-0 flex items-center justify-center text-[#78716C] hover:text-[#1C1917] cursor-pointer"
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
                  className="w-full min-h-[48px] px-4 py-3 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{pwChanging ? 'Đang xác thực & cập nhật...' : 'Cập nhật mật khẩu mới'}</span>
                </button>
              </form>
            </div>

            {/* Đăng xuất */}
            <div className="bg-[#FFFFFF] border border-[#EFE6E0] shadow-xs rounded-2xl p-5">
              <button
                type="button"
                onClick={logout}
                className="w-full min-h-[48px] px-4 py-3 bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Đăng xuất khỏi hệ thống</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Màn hình Chi tiết sự kiện */}
      {selectedEvent && (() => {
        const activeEvt = eventsById[selectedEvent.id] || selectedEvent;
        const activeEffectiveStatus = getEffectiveEventStatus(activeEvt, serverNow);
        const myPart = myParticipationByEventId[activeEvt.id];
        const regWindow = evaluateEventRegistrationWindow(activeEvt, serverNow);
        const ciWindow = evaluateCheckInWindow(activeEvt, serverNow);
        const coWindow = evaluateCheckOutWindow(activeEvt, serverNow);

        const ciStatus =
          myPart?.checkInStatus || (myPart?.checkInAt ? 'pending_review' : 'none');
        const coStatus =
          myPart?.checkOutStatus || (myPart?.checkOutAt ? 'pending_review' : 'none');

        const partSummary = myPart
          ? getParticipationResultSummary(myPart, activeEvt.points)
          : null;

        const renderMilestoneBadge = (status: string) => {
          if (status === 'approved') {
            return (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] text-[11px] font-bold">
                <CheckCircle2 className="w-3 h-3" />
                Đã duyệt
              </span>
            );
          }
          if (status === 'pending_review') {
            return (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A] text-[11px] font-bold">
                <Clock className="w-3 h-3" />
                Chờ duyệt
              </span>
            );
          }
          if (status === 'rejected') {
            return (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] text-[11px] font-bold">
                <XCircle className="w-3 h-3" />
                Bị từ chối
              </span>
            );
          }
          return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F5F5F4] text-[#78716C] border border-[#E7E5E4] text-[11px] font-semibold">
              Chưa điểm danh
            </span>
          );
        };

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="event-detail-title"
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div className="bg-[#FFFFFF] w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-[#EFE6E0] max-h-[92vh] flex flex-col overflow-hidden">
              <div className="px-5 py-4 border-b border-[#EFE6E0] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#78716C]">
                  Chi tiết sự kiện rèn luyện
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRegisterError(null);
                    setRegisterSuccess(null);
                    setSelectedEvent(null);
                  }}
                  aria-label="Đóng chi tiết sự kiện"
                  className="min-h-[40px] min-w-[40px] -mr-2 rounded-xl hover:bg-[#FAF7F5] flex items-center justify-center text-[#78716C] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span
                      className={`text-xs font-bold ${
                        EVENT_STATUS_LABELS[activeEffectiveStatus].colorClass
                      }`}
                    >
                      {EVENT_STATUS_LABELS[activeEffectiveStatus].text}
                    </span>
                    <span className="tabular-nums text-sm font-bold text-[#15803D]">
                      +{formatPoints(
                        getEffectiveEventPointsForParticipation(myPart, activeEvt.points)
                      )}{' '}
                      điểm rèn luyện
                    </span>
                  </div>
                  <h2
                    id="event-detail-title"
                    className="text-lg font-bold text-[#1C1917] leading-snug"
                  >
                    {activeEvt.title}
                  </h2>
                  <p className="mt-1.5 text-xs text-[#78716C] font-mono tabular-nums">
                    Thời gian tổ chức: {formatDateVN(activeEvt.eventDate, true)}
                  </p>
                </div>

                {registerError && (
                  <div
                    role="alert"
                    className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3 text-xs text-[#DC2626] font-medium flex items-center gap-2"
                  >
                    <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
                    <span>{registerError}</span>
                  </div>
                )}

                {registerSuccess && (
                  <div
                    role="status"
                    className="bg-[#DCFCE7] border border-[#BBF7D0] rounded-xl p-3 text-xs text-[#15803D] font-medium flex items-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span>{registerSuccess}</span>
                  </div>
                )}

                {/* 1. KHỐI CỔNG ĐĂNG KÝ THAM GIA */}
                <div className="bg-[#FAF7F5] border border-[#EFE6E0] rounded-xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#1C1917]">
                        1. Đăng ký tham gia sự kiện ({currentUser.studentCode})
                      </div>
                      {myPart ? (
                        <div className="mt-1.5 space-y-0.5">
                          <div className="flex items-center gap-1.5 text-sm font-bold text-[#15803D]">
                            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                            <span>Đã đăng ký tham gia</span>
                          </div>
                          {myPart.registeredAt && (
                            <p className="text-[11px] font-mono text-[#78716C]">
                              Thời gian đăng ký: {formatDateVN(myPart.registeredAt, true)}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="mt-1.5 space-y-1">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917]">
                            <span
                              className={
                                regWindow.isOpen
                                  ? 'text-[#15803D] font-bold'
                                  : 'text-[#DC2626] font-bold'
                              }
                            >
                              {regWindow.isOpen ? 'Đang mở đăng ký' : 'Đã đóng đăng ký'}
                            </span>
                            {regWindow.detail && (
                              <>
                                <span>·</span>
                                <span className="font-mono text-[11px] text-[#78716C]">
                                  {regWindow.detail}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {!myPart && (
                      regWindow.isOpen ? (
                        <button
                          type="button"
                          disabled={registeringEventId === activeEvt.id}
                          onClick={() => handleRegisterSelectedEvent(activeEvt.id)}
                          className="h-10 px-4 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer shrink-0"
                        >
                          {registeringEventId === activeEvt.id
                            ? 'Đang đăng ký...'
                            : 'Đăng ký tham gia'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="h-10 px-3.5 bg-[#F5F5F4] text-[#A8A29E] border border-[#E7E5E4] text-xs font-semibold rounded-xl cursor-not-allowed shrink-0 flex items-center gap-1.5"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Đã đóng đăng ký</span>
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* 2. KHỐI ĐIỂM DANH CHỤP ẢNH CHECK-IN / CHECK-OUT */}
                <div className="bg-[#FAF7F5] border border-[#EFE6E0] rounded-xl p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#1C1917]">
                      <Camera className="w-4 h-4 text-[#DC2626] shrink-0" />
                      <span>2. Điểm danh chụp ảnh Check-in / Check-out</span>
                    </div>
                    {partSummary && (
                      <span className="text-xs font-bold text-[#15803D]">
                        {partSummary.resultLabel} (+{formatPoints(partSummary.earnedPoints)} đ)
                      </span>
                    )}
                  </div>

                  {/* Khóa bắt buộc đã đăng ký mới được điểm danh */}
                  {!myPart ? (
                    <div className="space-y-3">
                      <div
                        role="alert"
                        className="bg-[#FEF3C7] border border-[#FDE68A] rounded-xl p-3 text-xs text-[#B45309] font-semibold flex items-start gap-2"
                      >
                        <Lock className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                        <span>Bạn chưa đăng ký sự kiện này nên không thể điểm danh</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled
                          className="h-10 px-3 bg-[#F5F5F4] text-[#A8A29E] border border-[#E7E5E4] text-xs font-semibold rounded-xl cursor-not-allowed flex items-center justify-center gap-1.5"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Chụp ảnh Check-in</span>
                        </button>
                        <button
                          type="button"
                          disabled
                          className="h-10 px-3 bg-[#F5F5F4] text-[#A8A29E] border border-[#E7E5E4] text-xs font-semibold rounded-xl cursor-not-allowed flex items-center justify-center gap-1.5"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Chụp ảnh Check-out</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* MỐC CHECK-IN */}
                      <div className="bg-[#FFFFFF] border border-[#EFE6E0] rounded-xl p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-[#1C1917]">
                                Mốc Check-in
                              </span>
                              {renderMilestoneBadge(ciStatus)}
                            </div>
                            <div className="mt-1 text-[11px] text-[#78716C]">
                              <span
                                className={
                                  ciWindow.isOpen
                                    ? 'font-bold text-[#15803D]'
                                    : 'font-semibold text-[#78716C]'
                                }
                              >
                                {ciWindow.label}
                              </span>
                              {ciWindow.detail && (
                                <>
                                  {' '}· <span className="font-mono">{ciWindow.detail}</span>
                                </>
                              )}
                            </div>
                            {myPart.checkInAt && (
                              <div className="mt-0.5 text-[11px] font-mono text-[#78716C]">
                                Thời gian ghi nhận: {formatDateVN(myPart.checkInAt, true)}
                              </div>
                            )}
                          </div>

                          {myPart.checkInPhotoUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewPhotoModal({
                                  url: myPart.checkInPhotoUrl!,
                                  title: `Ảnh Check-in · ${currentUser.studentCode}`,
                                  timestamp: formatDateVN(myPart.checkInAt, true),
                                })
                              }
                              className="group relative w-16 h-12 rounded-lg overflow-hidden border border-[#E7E5E4] shrink-0 cursor-pointer bg-slate-900"
                              title="Bấm để xem rõ ảnh Check-in đã nộp"
                            >
                              <img
                                src={getOptimizedCloudinaryThumbnailUrl(myPart.checkInPhotoUrl)}
                                alt="Ảnh Check-in đã nộp"
                                loading="lazy"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                              <span className="absolute inset-x-0 bottom-0 bg-black/65 text-white text-[9px] font-semibold text-center py-0.5">
                                Xem ảnh
                              </span>
                            </button>
                          )}
                        </div>

                        {ciStatus === 'rejected' && (
                          <div
                            role="alert"
                            className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-2.5 text-xs text-[#DC2626] font-semibold flex items-start gap-2"
                          >
                            <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                            <span>
                              Ảnh trước đã bị từ chối, vui lòng chụp và gửi lại
                            </span>
                          </div>
                        )}

                        {ciStatus !== 'approved' && (
                          ciWindow.isOpen ? (
                            <button
                              type="button"
                              onClick={() =>
                                setCameraModalState({
                                  eventId: activeEvt.id,
                                  eventTitle: activeEvt.title,
                                  milestone: 'checkin',
                                })
                              }
                              className={`w-full h-10 px-3.5 text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                                ciStatus === 'none'
                                  ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white'
                                  : 'bg-[#FFF7ED] hover:bg-[#FFEDD5] text-[#9A3412] border border-[#FED7AA]'
                              }`}
                            >
                              {ciStatus === 'none' ? (
                                <>
                                  <Camera className="w-4 h-4" />
                                  <span>Chụp ảnh Check-in</span>
                                </>
                              ) : (
                                <>
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>Chụp & gửi lại ảnh mới</span>
                                </>
                              )}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled
                              className="w-full h-9 px-3 bg-[#F5F5F4] text-[#A8A29E] border border-[#E7E5E4] text-xs font-semibold rounded-xl cursor-not-allowed flex items-center justify-center gap-1.5"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              <span>Cổng Check-in đang đóng</span>
                            </button>
                          )
                        )}
                      </div>

                      {/* MỐC CHECK-OUT */}
                      <div className="bg-[#FFFFFF] border border-[#EFE6E0] rounded-xl p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-[#1C1917]">
                                Mốc Check-out
                              </span>
                              {renderMilestoneBadge(coStatus)}
                            </div>
                            <div className="mt-1 text-[11px] text-[#78716C]">
                              <span
                                className={
                                  coWindow.isOpen
                                    ? 'font-bold text-[#15803D]'
                                    : 'font-semibold text-[#78716C]'
                                }
                              >
                                {coWindow.label}
                              </span>
                              {coWindow.detail && (
                                <>
                                  {' '}· <span className="font-mono">{coWindow.detail}</span>
                                </>
                              )}
                            </div>
                            {myPart.checkOutAt && (
                              <div className="mt-0.5 text-[11px] font-mono text-[#78716C]">
                                Thời gian ghi nhận: {formatDateVN(myPart.checkOutAt, true)}
                              </div>
                            )}
                          </div>

                          {myPart.checkOutPhotoUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewPhotoModal({
                                  url: myPart.checkOutPhotoUrl!,
                                  title: `Ảnh Check-out · ${currentUser.studentCode}`,
                                  timestamp: formatDateVN(myPart.checkOutAt, true),
                                })
                              }
                              className="group relative w-16 h-12 rounded-lg overflow-hidden border border-[#E7E5E4] shrink-0 cursor-pointer bg-slate-900"
                              title="Bấm để xem rõ ảnh Check-out đã nộp"
                            >
                              <img
                                src={getOptimizedCloudinaryThumbnailUrl(myPart.checkOutPhotoUrl)}
                                alt="Ảnh Check-out đã nộp"
                                loading="lazy"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                              <span className="absolute inset-x-0 bottom-0 bg-black/65 text-white text-[9px] font-semibold text-center py-0.5">
                                Xem ảnh
                              </span>
                            </button>
                          )}
                        </div>

                        {coStatus === 'rejected' && (
                          <div
                            role="alert"
                            className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-2.5 text-xs text-[#DC2626] font-semibold flex items-start gap-2"
                          >
                            <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                            <span>
                              Ảnh trước đã bị từ chối, vui lòng chụp và gửi lại
                            </span>
                          </div>
                        )}

                        {coStatus !== 'approved' && (
                          coWindow.isOpen ? (
                            <button
                              type="button"
                              onClick={() =>
                                setCameraModalState({
                                  eventId: activeEvt.id,
                                  eventTitle: activeEvt.title,
                                  milestone: 'checkout',
                                })
                              }
                              className={`w-full h-10 px-3.5 text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                                coStatus === 'none'
                                  ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white'
                                  : 'bg-[#FFF7ED] hover:bg-[#FFEDD5] text-[#9A3412] border border-[#FED7AA]'
                              }`}
                            >
                              {coStatus === 'none' ? (
                                <>
                                  <Camera className="w-4 h-4" />
                                  <span>Chụp ảnh Check-out</span>
                                </>
                              ) : (
                                <>
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>Chụp & gửi lại ảnh mới</span>
                                </>
                              )}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled
                              className="w-full h-9 px-3 bg-[#F5F5F4] text-[#A8A29E] border border-[#E7E5E4] text-xs font-semibold rounded-xl cursor-not-allowed flex items-center justify-center gap-1.5"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              <span>Cổng Check-out đang đóng</span>
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. KHỐI PHÚC KHẢO (CHỈ HIỆN VỚI SINH VIÊN ĐÃ ĐĂNG KÝ KHI SỰ KIỆN ĐÃ CHỐT) */}
                {(() => {
                  if (!myPart) return null;
                  const detailAppealBar = renderCardAppealBar(activeEvt);
                  if (!detailAppealBar) return null;
                  return (
                    <div className="bg-[#FAF7F5] border border-[#EFE6E0] rounded-xl overflow-hidden">
                      <div className="px-4 py-2.5 flex items-center gap-2 text-xs font-bold text-[#1C1917]">
                        <FileText className="w-4 h-4 text-[#DC2626] shrink-0" />
                        <span>3. Phúc khảo</span>
                      </div>
                      {detailAppealBar}
                    </div>
                  );
                })()}

                <div>
                  <h3 className="text-xs font-bold text-[#1C1917] mb-1.5">
                    Nội dung & Yêu cầu sự kiện
                  </h3>
                  <p className="text-sm text-[#78716C] leading-relaxed whitespace-pre-line">
                    {activeEvt.description || 'Chưa có mô tả chi tiết cho sự kiện này.'}
                  </p>
                </div>
              </div>

              <div className="p-4 border-t border-[#EFE6E0] bg-[#FAF7F5] flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setRegisterError(null);
                    setRegisterSuccess(null);
                    setSelectedEvent(null);
                  }}
                  className="w-full min-h-[44px] bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Phúc khảo (Gửi mới / Xem chi tiết đơn) */}
      {appealModalState && (
        <StudentAppealModal
          modalState={appealModalState}
          onClose={() => setAppealModalState(null)}
          onSubmitAppeal={submitStudentAppeal}
          onSwitchToAttempt2={
            appealModalState.canResubmitAttempt2
              ? () =>
                  setAppealModalState((prev) =>
                    prev
                      ? {
                          ...prev,
                          mode: 'submit',
                          attemptNumber: 2,
                        }
                      : null
                  )
              : undefined
          }
        />
      )}

      {/* Modal Chụp ảnh Camera trực tiếp với Watermark & Xem lại trước khi gửi */}
      {cameraModalState && (
        <CameraCaptureModal
          isOpen={true}
          onClose={() => setCameraModalState(null)}
          studentName={currentUser.fullName}
          studentCode={currentUser.studentCode}
          eventTitle={cameraModalState.eventTitle}
          milestone={cameraModalState.milestone}
          isSubmitting={submittingPhoto}
          onConfirmSubmit={(captured) =>
            handleConfirmMilestonePhoto(
              cameraModalState.eventId,
              cameraModalState.milestone,
              captured
            )
          }
        />
      )}

      {/* Lightbox xem ảnh đã nộp rõ nét */}
      {previewPhotoModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between text-white">
              <div>
                <h3 className="text-sm font-bold">{previewPhotoModal.title}</h3>
                <p className="text-xs text-slate-400 font-mono">
                  Ghi nhận lúc: {previewPhotoModal.timestamp}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhotoModal(null)}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 bg-black flex items-center justify-center">
              <img
                src={previewPhotoModal.url}
                alt={previewPhotoModal.title}
                className="max-h-[75vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* Fixed Bottom Navigation */}
      <nav
        aria-label="Điều hướng phân hệ sinh viên"
        className="fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#FFFFFF] border-t border-[#EFE6E0]"
      >
        <div className="max-w-xl mx-auto h-full grid grid-cols-4">
          <button
            type="button"
            onClick={() => setActiveTab('events')}
            className={`relative flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
              activeTab === 'events'
                ? 'text-[#DC2626] font-bold'
                : 'text-[#78716C] hover:text-[#DC2626] font-medium'
            }`}
          >
            {activeTab === 'events' && (
              <span className="absolute top-0 inset-x-5 h-0.5 bg-[#DC2626] rounded-b-full" />
            )}
            <Calendar className="w-5 h-5" />
            <span className="text-[11px] mt-1">Sự kiện</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('points')}
            className={`relative flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
              activeTab === 'points'
                ? 'text-[#DC2626] font-bold'
                : 'text-[#78716C] hover:text-[#DC2626] font-medium'
            }`}
          >
            {activeTab === 'points' && (
              <span className="absolute top-0 inset-x-5 h-0.5 bg-[#DC2626] rounded-b-full" />
            )}
            <Award className="w-5 h-5" />
            <span className="text-[11px] mt-1">Điểm rèn luyện</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            aria-label="Thông báo"
            className={`relative flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
              activeTab === 'notifications'
                ? 'text-[#DC2626] font-bold'
                : 'text-[#78716C] hover:text-[#DC2626] font-medium'
            }`}
          >
            {activeTab === 'notifications' && (
              <span className="absolute top-0 inset-x-5 h-0.5 bg-[#DC2626] rounded-b-full" />
            )}
            <span className="relative inline-flex">
              <Bell className="w-5 h-5" />
              {hasUnreadNotifications && (
                <span
                  aria-label="Có thông báo chưa đọc"
                  className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#DC2626] ring-2 ring-[#FFFFFF]"
                />
              )}
            </span>
            <span className="text-[11px] mt-1">Thông báo</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`relative flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
              activeTab === 'profile'
                ? 'text-[#DC2626] font-bold'
                : 'text-[#78716C] hover:text-[#DC2626] font-medium'
            }`}
          >
            {activeTab === 'profile' && (
              <span className="absolute top-0 inset-x-5 h-0.5 bg-[#DC2626] rounded-b-full" />
            )}
            <User className="w-5 h-5" />
            <span className="text-[11px] mt-1">Cá nhân</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
