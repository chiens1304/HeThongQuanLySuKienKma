import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import {
  EventDoc,
  EventStatus,
  ExcelParsedRow,
  ParticipationDoc,
  SemesterDoc,
  UserDoc,
  UserRole,
} from '../types/models';
import {
  canAdminToggleRole,
  clearPendingRegistrationProfile,
  computeImagesExpireAt,
  loadPendingRegistrationProfile,
  normalizeStudentCode,
  savePendingRegistrationProfile,
  translateFirebaseAuthError,
  validateAndExtractActvnEmail,
} from '../utils/logic';

export interface OnboardingPendingInfo {
  uid: string;
  email: string;
  studentCode: string;
  suggestedFullName: string;
}

export interface UnverifiedGateInfo {
  uid: string;
  email: string;
  emailVerified: boolean;
  isInvalidDomain: boolean;
}

interface AppContextValue {
  authReady: boolean;
  isDemoMode: boolean;
  currentUser: UserDoc | null;
  unverifiedGateUser: UnverifiedGateInfo | null;
  onboardingPending: OnboardingPendingInfo | null;
  authError: string | null;
  clearAuthError: () => void;
  viewMode: 'student' | 'admin';
  setViewMode: (mode: 'student' | 'admin') => void;
  semesters: SemesterDoc[];
  selectedSemesterId: string;
  setSelectedSemesterId: (id: string) => void;
  events: EventDoc[];
  users: UserDoc[];
  participations: ParticipationDoc[];
  // Email/Password Auth Actions
  loginWithEmailPassword: (email: string, password: string) => Promise<void>;
  registerWithEmailPassword: (params: {
    email: string;
    password: string;
    fullName: string;
    className: string;
  }) => Promise<void>;
  checkEmailVerificationNow: () => Promise<boolean>;
  resendVerificationEmail: () => Promise<void>;
  sendPasswordResetLink: (email: string) => Promise<void>;
  changePasswordOnWeb: (currentPassword: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  completeFirstTimeProfile: (fullName: string, className: string) => Promise<void>;
  // Admin Actions
  createSemester: (name: string, isCurrent: boolean) => Promise<void>;
  setCurrentSemester: (semesterId: string) => Promise<void>;
  createEvent: (payload: {
    title: string;
    semesterId: string;
    eventDate: Date;
    points: number;
    description: string;
    status: EventStatus;
  }) => Promise<void>;
  updateEvent: (
    eventId: string,
    payload: {
      title: string;
      semesterId: string;
      eventDate: Date;
      points: number;
      description: string;
      status: EventStatus;
    }
  ) => Promise<void>;
  deleteEvent: (eventId: string) => Promise<void>;
  finalizeEvent: (eventId: string) => Promise<void>;
  importExcelParticipations: (
    eventId: string,
    validAttendedRows: ExcelParsedRow[]
  ) => Promise<{ savedCount: number; newUsersCount: number }>;
  upsertManualParticipation: (params: {
    eventId: string;
    studentCode: string;
    fullName: string;
    className: string;
    note: string;
  }) => Promise<void>;
  removeParticipation: (eventId: string, studentCode: string) => Promise<void>;
  toggleUserAdminRole: (targetStudentCode: string, nextRole: UserRole) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const INITIAL_DEMO_SEMESTERS: SemesterDoc[] = [
  {
    id: 'sem_2026_hk1',
    name: 'Học kỳ 1 - Năm học 2026-2027',
    isCurrent: true,
    createdAt: new Date('2026-08-15T08:00:00Z'),
  },
  {
    id: 'sem_2025_hk2',
    name: 'Học kỳ 2 - Năm học 2025-2026',
    isCurrent: false,
    createdAt: new Date('2026-01-10T08:00:00Z'),
  },
];

const INITIAL_DEMO_USERS: UserDoc[] = [
  {
    studentCode: 'CT110001',
    uid: 'demo_uid_admin_01',
    email: 'ct110001@actvn.edu.vn',
    fullName: 'Nguyễn Minh Quân',
    className: 'CT7A',
    role: 'admin',
    promotedBy: 'SYSTEM_CONSOLE',
    updatedAt: new Date('2026-09-01T08:00:00Z'),
  },
  {
    studentCode: 'CT110159',
    uid: 'demo_uid_student_159',
    email: 'ct110159@actvn.edu.vn',
    fullName: 'Trần Hoàng Bảo',
    className: 'CT7A',
    role: 'student',
    promotedBy: null,
    updatedAt: new Date('2026-09-05T09:30:00Z'),
  },
  {
    studentCode: 'AT190204',
    uid: 'demo_uid_student_204',
    email: 'at190204@actvn.edu.vn',
    fullName: 'Lê Thu Hà',
    className: 'AT19B',
    role: 'student',
    promotedBy: null,
    updatedAt: new Date('2026-09-06T10:00:00Z'),
  },
  {
    studentCode: 'AT190315',
    uid: null,
    email: 'at190315@actvn.edu.vn',
    fullName: 'Phạm Quốc Khánh',
    className: 'AT19B',
    role: 'student',
    promotedBy: null,
    updatedAt: new Date('2026-09-10T14:20:00Z'),
  },
  {
    studentCode: 'DT060118',
    uid: 'demo_uid_student_118',
    email: 'dt060118@actvn.edu.vn',
    fullName: 'Vũ Ngọc Ánh',
    className: 'DT6A',
    role: 'student',
    promotedBy: null,
    updatedAt: new Date('2026-09-12T11:15:00Z'),
  },
  {
    studentCode: 'CT110220',
    uid: null,
    email: 'ct110220@actvn.edu.vn',
    fullName: 'Đỗ Tuấn Kiệt',
    className: 'CT7B',
    role: 'student',
    promotedBy: null,
    updatedAt: new Date('2026-09-15T16:00:00Z'),
  },
];

const INITIAL_DEMO_EVENTS: EventDoc[] = [
  {
    id: 'evt_ctf_2026',
    title: 'Hội thảo An toàn thông tin & Diễn tập KMA CTF 2026',
    semesterId: 'sem_2026_hk1',
    eventDate: new Date('2026-10-18T08:00:00Z'),
    points: 15,
    description:
      'Hội thảo chuyên đề về bảo mật hệ thống mạng, phân tích mã độc và diễn tập thực chiến CTF dành cho sinh viên các khóa An toàn thông tin & Công nghệ thông tin tại Hội trường lớn Học viện Kỹ thuật Mật mã.',
    status: 'finalized',
    isCheckInOpen: false,
    isCheckOutOpen: false,
    finalizedAt: new Date('2026-10-20T10:00:00Z'),
    imagesExpireAt: new Date('2026-10-27T10:00:00Z'),
    imagesPurgedAt: null,
    createdAt: new Date('2026-10-01T08:00:00Z'),
  },
  {
    id: 'evt_blood_2026',
    title: 'Ngày hội Hiến máu tình nguyện "Giọt hồng Mật mã"',
    semesterId: 'sem_2026_hk1',
    eventDate: new Date('2026-11-12T07:30:00Z'),
    points: 20,
    description:
      'Chương trình hiến máu nhân đạo thường niên phối hợp cùng Viện Huyết học - Truyền máu Trung ương tổ chức tại Sân nhà A - Học viện Kỹ thuật Mật mã.',
    status: 'finalized',
    isCheckInOpen: false,
    isCheckOutOpen: false,
    finalizedAt: new Date('2026-11-14T09:00:00Z'),
    imagesExpireAt: new Date('2026-11-21T09:00:00Z'),
    imagesPurgedAt: null,
    createdAt: new Date('2026-11-01T08:00:00Z'),
  },
  {
    id: 'evt_ai_sec_2026',
    title: 'Tọa đàm Nghiên cứu Khoa học & Ứng dụng Mật mã hậu lượng tử',
    semesterId: 'sem_2026_hk1',
    eventDate: new Date('2026-11-28T13:30:00Z'),
    points: 10,
    description:
      'Định hướng đề tài nghiên cứu khoa học sinh viên năm học 2026-2027, trao đổi trực tiếp cùng các giảng viên và chuyên gia Ban Cơ yếu Chính phủ.',
    status: 'reviewing',
    isCheckInOpen: false,
    isCheckOutOpen: false,
    finalizedAt: null,
    imagesExpireAt: null,
    imagesPurgedAt: null,
    createdAt: new Date('2026-11-15T08:00:00Z'),
  },
  {
    id: 'evt_career_2026',
    title: 'Ngày hội Việc làm & Kết nối Doanh nghiệp CNTT - ATTT 2026',
    semesterId: 'sem_2026_hk1',
    eventDate: new Date('2026-12-20T08:00:00Z'),
    points: 12,
    description:
      'Cơ hội thực tập và tuyển dụng trực tiếp từ 30+ doanh nghiệp công nghệ và an toàn thông tin hàng đầu. Sinh viên mang theo thẻ sinh viên khi check-in.',
    status: 'upcoming',
    isCheckInOpen: false,
    isCheckOutOpen: false,
    finalizedAt: null,
    imagesExpireAt: null,
    imagesPurgedAt: null,
    createdAt: new Date('2026-11-25T08:00:00Z'),
  },
  {
    id: 'evt_olympic_2025',
    title: 'Tổng kết Olympic Tin học & Toán học Sinh viên toàn quốc',
    semesterId: 'sem_2025_hk2',
    eventDate: new Date('2026-04-15T08:30:00Z'),
    points: 15,
    description:
      'Lễ tuyên dương và trao thưởng các đội tuyển Olympic sinh viên Học viện Kỹ thuật Mật mã đạt giải cấp Quốc gia.',
    status: 'finalized',
    isCheckInOpen: false,
    isCheckOutOpen: false,
    finalizedAt: new Date('2026-04-18T10:00:00Z'),
    imagesExpireAt: new Date('2026-04-25T10:00:00Z'),
    imagesPurgedAt: null,
    createdAt: new Date('2026-04-01T08:00:00Z'),
  },
];

const INITIAL_DEMO_PARTICIPATIONS: ParticipationDoc[] = [
  {
    id: 'evt_ctf_2026_CT110001',
    eventId: 'evt_ctf_2026',
    semesterId: 'sem_2026_hk1',
    studentCode: 'CT110001',
    fullName: 'Nguyễn Minh Quân',
    className: 'CT7A',
    note: 'Ban tổ chức kỹ thuật',
    source: 'excel_import',
    status: 'approved',
    checkInPhotoPath: null,
    checkInAt: null,
    checkOutPhotoPath: null,
    checkOutAt: null,
    reviewedBy: 'CT110001',
    reviewedAt: new Date('2026-10-19T14:00:00Z'),
  },
  {
    id: 'evt_ctf_2026_CT110159',
    eventId: 'evt_ctf_2026',
    semesterId: 'sem_2026_hk1',
    studentCode: 'CT110159',
    fullName: 'Trần Hoàng Bảo',
    className: 'CT7A',
    note: 'Tham gia đầy đủ 2 phiên',
    source: 'excel_import',
    status: 'approved',
    checkInPhotoPath: null,
    checkInAt: null,
    checkOutPhotoPath: null,
    checkOutAt: null,
    reviewedBy: 'CT110001',
    reviewedAt: new Date('2026-10-19T14:00:00Z'),
  },
  {
    id: 'evt_ctf_2026_AT190204',
    eventId: 'evt_ctf_2026',
    semesterId: 'sem_2026_hk1',
    studentCode: 'AT190204',
    fullName: 'Lê Thu Hà',
    className: 'AT19B',
    note: 'Đội thi CTF vòng chung kết',
    source: 'excel_import',
    status: 'approved',
    checkInPhotoPath: null,
    checkInAt: null,
    checkOutPhotoPath: null,
    checkOutAt: null,
    reviewedBy: 'CT110001',
    reviewedAt: new Date('2026-10-19T14:00:00Z'),
  },
  {
    id: 'evt_blood_2026_CT110001',
    eventId: 'evt_blood_2026',
    semesterId: 'sem_2026_hk1',
    studentCode: 'CT110001',
    fullName: 'Nguyễn Minh Quân',
    className: 'CT7A',
    note: 'Đội trưởng tình nguyện viên',
    source: 'manual',
    status: 'approved',
    checkInPhotoPath: null,
    checkInAt: null,
    checkOutPhotoPath: null,
    checkOutAt: null,
    reviewedBy: 'CT110001',
    reviewedAt: new Date('2026-11-13T10:00:00Z'),
  },
  {
    id: 'evt_blood_2026_CT110159',
    eventId: 'evt_blood_2026',
    semesterId: 'sem_2026_hk1',
    studentCode: 'CT110159',
    fullName: 'Trần Hoàng Bảo',
    className: 'CT7A',
    note: 'Hiến máu 350ml',
    source: 'excel_import',
    status: 'approved',
    checkInPhotoPath: null,
    checkInAt: null,
    checkOutPhotoPath: null,
    checkOutAt: null,
    reviewedBy: 'CT110001',
    reviewedAt: new Date('2026-11-13T10:00:00Z'),
  },
  {
    id: 'evt_blood_2026_DT060118',
    eventId: 'evt_blood_2026',
    semesterId: 'sem_2026_hk1',
    studentCode: 'DT060118',
    fullName: 'Vũ Ngọc Ánh',
    className: 'DT6A',
    note: 'Tình nguyện viên điều phối',
    source: 'excel_import',
    status: 'approved',
    checkInPhotoPath: null,
    checkInAt: null,
    checkOutPhotoPath: null,
    checkOutAt: null,
    reviewedBy: 'CT110001',
    reviewedAt: new Date('2026-11-13T10:00:00Z'),
  },
  {
    id: 'evt_ai_sec_2026_CT110001',
    eventId: 'evt_ai_sec_2026',
    semesterId: 'sem_2026_hk1',
    studentCode: 'CT110001',
    fullName: 'Nguyễn Minh Quân',
    className: 'CT7A',
    note: 'Chờ ban chủ nhiệm khoa xác nhận',
    source: 'web_checkin',
    status: 'pending_review',
    checkInPhotoPath: null,
    checkInAt: null,
    checkOutPhotoPath: null,
    checkOutAt: null,
    reviewedBy: null,
    reviewedAt: null,
  },
];

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const autostartMode = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart');
  }, []);

  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => Boolean(autostartMode));
  const [authReady, setAuthReady] = useState<boolean>(() => Boolean(autostartMode));
  const [currentUser, setCurrentUser] = useState<UserDoc | null>(() => {
    if (autostartMode === '1' || autostartMode === 'admin') {
      return INITIAL_DEMO_USERS[0];
    }
    if (autostartMode === 'student') {
      return INITIAL_DEMO_USERS[1];
    }
    return null;
  });
  const [unverifiedGateUser, setUnverifiedGateUser] = useState<UnverifiedGateInfo | null>(() => {
    if (autostartMode === 'unverified') {
      return {
        uid: 'demo_uid_unverified',
        email: 'ct110999@actvn.edu.vn',
        emailVerified: false,
        isInvalidDomain: false,
      };
    }
    return null;
  });
  const [onboardingPending, setOnboardingPending] = useState<OnboardingPendingInfo | null>(() => {
    if (autostartMode === 'onboarding') {
      return {
        uid: 'demo_uid_new_student',
        email: 'ct110888@actvn.edu.vn',
        studentCode: 'CT110888',
        suggestedFullName: '',
      };
    }
    return null;
  });
  const [authError, setAuthError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'student' | 'admin'>(() => {
    if (autostartMode === 'student') return 'student';
    return 'admin';
  });

  const [semesters, setSemesters] = useState<SemesterDoc[]>(() =>
    autostartMode ? INITIAL_DEMO_SEMESTERS : []
  );
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>(() =>
    autostartMode ? 'sem_2026_hk1' : ''
  );
  const [events, setEvents] = useState<EventDoc[]>(() =>
    autostartMode ? INITIAL_DEMO_EVENTS : []
  );
  const [users, setUsers] = useState<UserDoc[]>(() =>
    autostartMode ? INITIAL_DEMO_USERS : []
  );
  const [participations, setParticipations] = useState<ParticipationDoc[]>(() =>
    autostartMode ? INITIAL_DEMO_PARTICIPATIONS : []
  );

  /**
   * Đồng bộ hồ sơ người dùng với Firestore ngay khi user.emailVerified === true
   */
  const syncVerifiedUserWithFirestore = useCallback(async (firebaseUser: FirebaseUser) => {
    const check = validateAndExtractActvnEmail(firebaseUser.email);
    if (!check.isValid || !check.studentCode || !check.normalizedEmail) {
      setCurrentUser(null);
      setOnboardingPending(null);
      setUnverifiedGateUser({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        emailVerified: firebaseUser.emailVerified,
        isInvalidDomain: true,
      });
      return;
    }

    if (!firebaseUser.emailVerified) {
      setCurrentUser(null);
      setOnboardingPending(null);
      setUnverifiedGateUser({
        uid: firebaseUser.uid,
        email: check.normalizedEmail,
        emailVerified: false,
        isInvalidDomain: false,
      });
      return;
    }

    setUnverifiedGateUser(null);
    const studentCode = check.studentCode;
    const userDocPath = `users/${studentCode}`;
    const userRef = doc(db, 'users', studentCode);

    try {
      await firebaseUser.getIdToken(true);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const data = snap.data() as Omit<UserDoc, 'studentCode'>;
        // Nếu đã tồn tại (từ file Excel cũ của Admin):
        // Chỉ cập nhật gắn uid: user.uid, email: user.email, updatedAt: serverTimestamp() nếu uid đang trống
        // Tuyệt đối không ghi đè role, giữ nguyên lịch sử tham gia và điểm rèn luyện
        if (data.uid === null || data.uid === undefined) {
          try {
            await updateDoc(userRef, {
              uid: firebaseUser.uid,
              email: check.normalizedEmail,
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, userDocPath);
          }
        }

        // Xóa dữ liệu tạm trong localStorage nếu có
        clearPendingRegistrationProfile(check.normalizedEmail);

        const loadedUser: UserDoc = {
          studentCode,
          uid: firebaseUser.uid,
          email: check.normalizedEmail,
          fullName: data.fullName,
          className: data.className,
          role: data.role,
          promotedBy: data.promotedBy ?? null,
          updatedAt: data.updatedAt ?? null,
        };

        setCurrentUser(loadedUser);
        setOnboardingPending(null);
        setViewMode(loadedUser.role === 'admin' ? 'admin' : 'student');
      } else {
        // Nếu chưa tồn tại trong Firestore:
        // Lấy fullName và className từ localStorage đã lưu lúc đăng ký
        const pendingProfile = loadPendingRegistrationProfile(check.normalizedEmail);
        if (pendingProfile && pendingProfile.fullName && pendingProfile.className) {
          try {
            await setDoc(userRef, {
              uid: firebaseUser.uid,
              email: check.normalizedEmail,
              fullName: pendingProfile.fullName.slice(0, 120),
              className: pendingProfile.className.slice(0, 50),
              role: 'student',
              promotedBy: null,
              updatedAt: serverTimestamp(),
            });
            clearPendingRegistrationProfile(check.normalizedEmail);

            const createdUser: UserDoc = {
              studentCode,
              uid: firebaseUser.uid,
              email: check.normalizedEmail,
              fullName: pendingProfile.fullName.slice(0, 120),
              className: pendingProfile.className.slice(0, 50),
              role: 'student',
              promotedBy: null,
              updatedAt: Timestamp.now(),
            };
            setCurrentUser(createdUser);
            setOnboardingPending(null);
            setViewMode('student');
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, userDocPath);
          }
        } else {
          // Nếu không có trong localStorage (do đổi thiết bị khi bấm link xác thực), hiện nhanh form nhập Họ tên và Lớp
          setCurrentUser(null);
          setOnboardingPending({
            uid: firebaseUser.uid,
            email: check.normalizedEmail,
            studentCode,
            suggestedFullName: firebaseUser.displayName || '',
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, userDocPath);
    }
  }, []);

  // 1. Theo dõi trạng thái xác thực Firebase (Email & Password + Email Verification Gate)
  useEffect(() => {
    if (isDemoMode) return;

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser: FirebaseUser | null) => {
      if (!firebaseUser) {
        setCurrentUser(null);
        setUnverifiedGateUser(null);
        setOnboardingPending(null);
        setAuthReady(true);
        return;
      }

      await syncVerifiedUserWithFirestore(firebaseUser);
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, [isDemoMode, syncVerifiedUserWithFirestore]);

  // 2. Đồng bộ dữ liệu từ Firestore khi người dùng đã xác thực email và có hồ sơ
  useEffect(() => {
    if (isDemoMode || !authReady || !currentUser) return;

    const semQuery = query(collection(db, 'semesters'), limit(50));
    const unsubSemesters = onSnapshot(
      semQuery,
      (snap) => {
        const list: SemesterDoc[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || ''),
            isCurrent: Boolean(data.isCurrent),
            createdAt: data.createdAt || null,
          };
        });
        setSemesters(list);
        setSelectedSemesterId((prev) => {
          if (prev && list.some((s) => s.id === prev)) return prev;
          const current = list.find((s) => s.isCurrent);
          return current ? current.id : list[0]?.id || '';
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'semesters')
    );

    const evtQuery = query(collection(db, 'events'), limit(200));
    const unsubEvents = onSnapshot(
      evtQuery,
      (snap) => {
        const list: EventDoc[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: String(data.title || ''),
            semesterId: String(data.semesterId || ''),
            eventDate: data.eventDate,
            points: Number(data.points || 0),
            description: String(data.description || ''),
            status: (data.status as EventStatus) || 'upcoming',
            isCheckInOpen: Boolean(data.isCheckInOpen),
            isCheckOutOpen: Boolean(data.isCheckOutOpen),
            finalizedAt: data.finalizedAt || null,
            imagesExpireAt: data.imagesExpireAt || null,
            imagesPurgedAt: data.imagesPurgedAt || null,
            createdAt: data.createdAt || null,
          };
        });
        setEvents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'events')
    );

    const partQuery =
      currentUser.role === 'admin'
        ? query(collection(db, 'participations'), limit(2000))
        : query(
            collection(db, 'participations'),
            where('studentCode', '==', currentUser.studentCode),
            limit(200)
          );

    const unsubParticipations = onSnapshot(
      partQuery,
      (snap) => {
        const list: ParticipationDoc[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            eventId: String(data.eventId || ''),
            semesterId: String(data.semesterId || ''),
            studentCode: String(data.studentCode || ''),
            fullName: String(data.fullName || ''),
            className: String(data.className || ''),
            note: String(data.note || ''),
            source: data.source || 'excel_import',
            status: data.status || 'approved',
            checkInPhotoPath: data.checkInPhotoPath || null,
            checkInAt: data.checkInAt || null,
            checkOutPhotoPath: data.checkOutPhotoPath || null,
            checkOutAt: data.checkOutAt || null,
            reviewedBy: data.reviewedBy || null,
            reviewedAt: data.reviewedAt || null,
          };
        });
        setParticipations(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'participations')
    );

    let unsubUsers: (() => void) | undefined;
    if (currentUser.role === 'admin') {
      const usersQuery = query(collection(db, 'users'), limit(1000));
      unsubUsers = onSnapshot(
        usersQuery,
        (snap) => {
          const list: UserDoc[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              studentCode: d.id,
              uid: data.uid ?? null,
              email: String(data.email || ''),
              fullName: String(data.fullName || ''),
              className: String(data.className || ''),
              role: (data.role as UserRole) || 'student',
              promotedBy: data.promotedBy ?? null,
              updatedAt: data.updatedAt || null,
            };
          });
          setUsers(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      );
    } else {
      setUsers([currentUser]);
    }

    return () => {
      unsubSemesters();
      unsubEvents();
      unsubParticipations();
      if (unsubUsers) unsubUsers();
    };
  }, [isDemoMode, authReady, currentUser?.studentCode, currentUser?.role]);

  // Đăng nhập bằng Email & Mật khẩu
  const loginWithEmailPassword = async (email: string, password: string) => {
    setAuthError(null);
    const check = validateAndExtractActvnEmail(email);
    if (!check.isValid || !check.normalizedEmail) {
      const msg =
        check.errorMessage || 'Vui lòng sử dụng email do Học viện cấp (@actvn.edu.vn)';
      setAuthError(msg);
      throw new Error(msg);
    }

    try {
      await signInWithEmailAndPassword(auth, check.normalizedEmail, password);
    } catch (error: unknown) {
      const vnMsg = translateFirebaseAuthError(error);
      setAuthError(vnMsg);
      throw new Error(vnMsg);
    }
  };

  // Đăng ký tài khoản mới bằng Email & Mật khẩu
  // 1. Tạo tài khoản trên Firebase Auth bằng createUserWithEmailAndPassword
  // 2. Lưu tạm { fullName, className } vào localStorage (theo khóa gắn với email)
  // 3. Gọi ngay sendEmailVerification(user) và chuyển thẳng sang Màn hình Chờ xác thực email (chưa ghi vào Firestore ở bước này)
  const registerWithEmailPassword = async (params: {
    email: string;
    password: string;
    fullName: string;
    className: string;
  }) => {
    setAuthError(null);
    const check = validateAndExtractActvnEmail(params.email);
    if (!check.isValid || !check.normalizedEmail) {
      const msg =
        check.errorMessage || 'Vui lòng sử dụng email do Học viện cấp (@actvn.edu.vn)';
      setAuthError(msg);
      throw new Error(msg);
    }

    if (params.password.length < 6) {
      const msg = 'Mật khẩu phải có tối thiểu 6 ký tự.';
      setAuthError(msg);
      throw new Error(msg);
    }

    const cleanName = params.fullName.trim().replace(/\s+/g, ' ');
    const cleanClass = params.className.trim().toUpperCase();
    if (!cleanName || !cleanClass) {
      const msg = 'Vui lòng nhập đầy đủ Họ và tên và Lớp.';
      setAuthError(msg);
      throw new Error(msg);
    }

    // Lưu tạm vào localStorage trước khi tạo tài khoản để onAuthStateChanged nhận diện được ngay
    savePendingRegistrationProfile(check.normalizedEmail, cleanName, cleanClass);

    try {
      const credential = await createUserWithEmailAndPassword(
        auth,
        check.normalizedEmail,
        params.password
      );
      await sendEmailVerification(credential.user);
      setUnverifiedGateUser({
        uid: credential.user.uid,
        email: check.normalizedEmail,
        emailVerified: false,
        isInvalidDomain: false,
      });
    } catch (error: unknown) {
      const vnMsg = translateFirebaseAuthError(error);
      setAuthError(vnMsg);
      throw new Error(vnMsg);
    }
  };

  // Nút "Tôi đã xác thực": Gọi await user.reload(), sau đó gọi bắt buộc await user.getIdToken(true)
  const checkEmailVerificationNow = async (): Promise<boolean> => {
    setAuthError(null);
    if (isDemoMode && unverifiedGateUser) {
      setUnverifiedGateUser(null);
      setCurrentUser(INITIAL_DEMO_USERS[1]);
      setViewMode('student');
      return true;
    }

    const fbUser = auth.currentUser;
    if (!fbUser) {
      throw new Error('Phiên đăng nhập không tồn tại. Vui lòng đăng nhập lại.');
    }

    try {
      await fbUser.reload();
      await fbUser.getIdToken(true);

      const refreshedUser = auth.currentUser;
      if (!refreshedUser || !refreshedUser.emailVerified) {
        return false;
      }

      await syncVerifiedUserWithFirestore(refreshedUser);
      return true;
    } catch (error: unknown) {
      throw new Error(translateFirebaseAuthError(error));
    }
  };

  // Nút "Gửi lại email xác thực"
  const resendVerificationEmail = async (): Promise<void> => {
    setAuthError(null);
    if (isDemoMode) return;

    const fbUser = auth.currentUser;
    if (!fbUser) {
      throw new Error('Không tìm thấy tài khoản đang đăng nhập.');
    }

    try {
      await sendEmailVerification(fbUser);
    } catch (error: unknown) {
      throw new Error(translateFirebaseAuthError(error));
    }
  };

  // Quên mật khẩu: Nhập email @actvn.edu.vn -> gọi sendPasswordResetEmail
  const sendPasswordResetLink = async (email: string): Promise<void> => {
    setAuthError(null);
    const check = validateAndExtractActvnEmail(email);
    if (!check.isValid || !check.normalizedEmail) {
      const msg =
        check.errorMessage || 'Vui lòng sử dụng email do Học viện cấp (@actvn.edu.vn)';
      throw new Error(msg);
    }

    try {
      await sendPasswordResetEmail(auth, check.normalizedEmail);
    } catch (error: unknown) {
      throw new Error(translateFirebaseAuthError(error));
    }
  };

  // Đổi mật khẩu trực tiếp trên web: EmailAuthProvider.credential + reauthenticateWithCredential + updatePassword
  const changePasswordOnWeb = async (
    currentPassword: string,
    newPassword: string
  ): Promise<void> => {
    if (newPassword.length < 6) {
      throw new Error('Mật khẩu mới phải có tối thiểu 6 ký tự.');
    }

    if (isDemoMode) {
      if (!currentPassword.trim()) {
        throw new Error('Vui lòng nhập mật khẩu hiện tại.');
      }
      return;
    }

    const fbUser = auth.currentUser;
    if (!fbUser || !fbUser.email) {
      throw new Error('Không tìm thấy phiên đăng nhập hợp lệ.');
    }

    try {
      const credential = EmailAuthProvider.credential(fbUser.email, currentPassword);
      await reauthenticateWithCredential(fbUser, credential);
      await updatePassword(fbUser, newPassword);
    } catch (error: unknown) {
      throw new Error(translateFirebaseAuthError(error));
    }
  };

  const logout = async () => {
    if (isDemoMode) {
      setIsDemoMode(false);
      setCurrentUser(null);
      setUnverifiedGateUser(null);
      setOnboardingPending(null);
      return;
    }
    await signOut(auth);
    setCurrentUser(null);
    setUnverifiedGateUser(null);
    setOnboardingPending(null);
  };

  // Hoàn tất hồ sơ lần đầu (khi không tìm thấy dữ liệu tạm trong localStorage do đổi thiết bị)
  const completeFirstTimeProfile = async (fullName: string, className: string) => {
    if (!onboardingPending) return;
    const cleanName = fullName.trim().replace(/\s+/g, ' ').slice(0, 120);
    const cleanClass = className.trim().toUpperCase().slice(0, 50);
    if (!cleanName || !cleanClass) {
      throw new Error('Vui lòng nhập đầy đủ Họ và tên và Lớp.');
    }

    if (isDemoMode) {
      const newUser: UserDoc = {
        studentCode: onboardingPending.studentCode,
        uid: onboardingPending.uid,
        email: onboardingPending.email,
        fullName: cleanName,
        className: cleanClass,
        role: 'student',
        promotedBy: null,
        updatedAt: new Date(),
      };
      setUsers((prev) => [...prev, newUser]);
      setCurrentUser(newUser);
      setOnboardingPending(null);
      setViewMode('student');
      return;
    }

    const userPath = `users/${onboardingPending.studentCode}`;
    try {
      await setDoc(doc(db, 'users', onboardingPending.studentCode), {
        uid: onboardingPending.uid,
        email: onboardingPending.email,
        fullName: cleanName,
        className: cleanClass,
        role: 'student',
        promotedBy: null,
        updatedAt: serverTimestamp(),
      });
      clearPendingRegistrationProfile(onboardingPending.email);
      const createdUser: UserDoc = {
        studentCode: onboardingPending.studentCode,
        uid: onboardingPending.uid,
        email: onboardingPending.email,
        fullName: cleanName,
        className: cleanClass,
        role: 'student',
        promotedBy: null,
        updatedAt: Timestamp.now(),
      };
      setCurrentUser(createdUser);
      setOnboardingPending(null);
      setViewMode('student');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  };

  // Quản lý Học kỳ
  const createSemester = async (name: string, isCurrent: boolean) => {
    const cleanName = name.trim().slice(0, 120);
    if (!cleanName) throw new Error('Tên học kỳ không được để trống.');
    const newId = `sem_${Date.now()}`;

    if (isDemoMode) {
      setSemesters((prev) => {
        const updated = isCurrent ? prev.map((s) => ({ ...s, isCurrent: false })) : prev;
        return [
          {
            id: newId,
            name: cleanName,
            isCurrent,
            createdAt: new Date(),
          },
          ...updated,
        ];
      });
      if (isCurrent || !selectedSemesterId) {
        setSelectedSemesterId(newId);
      }
      return;
    }

    try {
      const batch = writeBatch(db);
      if (isCurrent) {
        semesters.forEach((s) => {
          if (s.isCurrent) {
            batch.update(doc(db, 'semesters', s.id), { isCurrent: false });
          }
        });
      }
      batch.set(doc(db, 'semesters', newId), {
        name: cleanName,
        isCurrent,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      if (isCurrent || !selectedSemesterId) {
        setSelectedSemesterId(newId);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `semesters/${newId}`);
    }
  };

  const setCurrentSemester = async (semesterId: string) => {
    if (isDemoMode) {
      setSemesters((prev) =>
        prev.map((s) => ({
          ...s,
          isCurrent: s.id === semesterId,
        }))
      );
      setSelectedSemesterId(semesterId);
      return;
    }

    try {
      const batch = writeBatch(db);
      semesters.forEach((s) => {
        if (s.id === semesterId && !s.isCurrent) {
          batch.update(doc(db, 'semesters', s.id), { isCurrent: true });
        } else if (s.id !== semesterId && s.isCurrent) {
          batch.update(doc(db, 'semesters', s.id), { isCurrent: false });
        }
      });
      await batch.commit();
      setSelectedSemesterId(semesterId);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `semesters/${semesterId}`);
    }
  };

  // Quản lý Sự kiện
  const createEvent = async (payload: {
    title: string;
    semesterId: string;
    eventDate: Date;
    points: number;
    description: string;
    status: EventStatus;
  }) => {
    const cleanTitle = payload.title.trim().slice(0, 200);
    const cleanDesc = payload.description.trim().slice(0, 3000);
    const pts = Math.max(0, Math.min(1000, Number(payload.points) || 0));
    const newId = `evt_${Date.now()}`;

    if (isDemoMode) {
      const newEvt: EventDoc = {
        id: newId,
        title: cleanTitle,
        semesterId: payload.semesterId,
        eventDate: payload.eventDate,
        points: pts,
        description: cleanDesc,
        status: payload.status,
        isCheckInOpen: false,
        isCheckOutOpen: false,
        finalizedAt: null,
        imagesExpireAt: null,
        imagesPurgedAt: null,
        createdAt: new Date(),
      };
      setEvents((prev) => [newEvt, ...prev]);
      return;
    }

    try {
      await setDoc(doc(db, 'events', newId), {
        title: cleanTitle,
        semesterId: payload.semesterId,
        eventDate: Timestamp.fromDate(payload.eventDate),
        points: pts,
        description: cleanDesc,
        status: payload.status,
        isCheckInOpen: false,
        isCheckOutOpen: false,
        finalizedAt: null,
        imagesExpireAt: null,
        imagesPurgedAt: null,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `events/${newId}`);
    }
  };

  const updateEvent = async (
    eventId: string,
    payload: {
      title: string;
      semesterId: string;
      eventDate: Date;
      points: number;
      description: string;
      status: EventStatus;
    }
  ) => {
    const cleanTitle = payload.title.trim().slice(0, 200);
    const cleanDesc = payload.description.trim().slice(0, 3000);
    const pts = Math.max(0, Math.min(1000, Number(payload.points) || 0));

    if (isDemoMode) {
      setEvents((prev) =>
        prev.map((e) =>
          e.id === eventId
            ? {
                ...e,
                title: cleanTitle,
                semesterId: payload.semesterId,
                eventDate: payload.eventDate,
                points: pts,
                description: cleanDesc,
                status: payload.status,
              }
            : e
        )
      );
      return;
    }

    try {
      await updateDoc(doc(db, 'events', eventId), {
        title: cleanTitle,
        semesterId: payload.semesterId,
        eventDate: Timestamp.fromDate(payload.eventDate),
        points: pts,
        description: cleanDesc,
        status: payload.status,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `events/${eventId}`);
    }
  };

  const deleteEvent = async (eventId: string) => {
    if (isDemoMode) {
      setEvents((prev) => prev.filter((e) => e.id !== eventId));
      setParticipations((prev) => prev.filter((p) => p.eventId !== eventId));
      return;
    }

    try {
      const partSnap = await getDocs(
        query(collection(db, 'participations'), where('eventId', '==', eventId), limit(500))
      );
      const batch = writeBatch(db);
      partSnap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(db, 'events', eventId));
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `events/${eventId}`);
    }
  };

  const finalizeEvent = async (eventId: string) => {
    const now = new Date();
    const expireDate = computeImagesExpireAt(now);

    if (isDemoMode) {
      setEvents((prev) =>
        prev.map((e) =>
          e.id === eventId
            ? {
                ...e,
                status: 'finalized',
                isCheckInOpen: false,
                isCheckOutOpen: false,
                finalizedAt: now,
                imagesExpireAt: expireDate,
              }
            : e
        )
      );
      return;
    }

    try {
      await updateDoc(doc(db, 'events', eventId), {
        status: 'finalized',
        isCheckInOpen: false,
        isCheckOutOpen: false,
        finalizedAt: serverTimestamp(),
        imagesExpireAt: Timestamp.fromDate(expireDate),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `events/${eventId}`);
    }
  };

  const importExcelParticipations = async (
    eventId: string,
    validAttendedRows: ExcelParsedRow[]
  ): Promise<{ savedCount: number; newUsersCount: number }> => {
    const targetEvent = events.find((e) => e.id === eventId);
    if (!targetEvent) {
      throw new Error('Không tìm thấy sự kiện đã chọn để import.');
    }
    const adminCode = currentUser?.studentCode || 'ADMIN';

    const existingUsersByCode = new Map<string, UserDoc>();
    users.forEach((u) => existingUsersByCode.set(u.studentCode, u));

    let newUsersCount = 0;

    if (isDemoMode) {
      const now = new Date();
      const updatedUsersMap = new Map(existingUsersByCode);
      const updatedParticipationsMap = new Map<string, ParticipationDoc>();
      participations.forEach((p) => updatedParticipationsMap.set(p.id, p));

      for (const row of validAttendedRows) {
        const code = normalizeStudentCode(row.studentCode);
        const partId = `${eventId}_${code}`;
        updatedParticipationsMap.set(partId, {
          id: partId,
          eventId,
          semesterId: targetEvent.semesterId,
          studentCode: code,
          fullName: row.fullName,
          className: row.className,
          note: row.note || '',
          source: 'excel_import',
          status: 'approved',
          checkInPhotoPath: null,
          checkInAt: null,
          checkOutPhotoPath: null,
          checkOutAt: null,
          reviewedBy: adminCode,
          reviewedAt: now,
        });

        const existingUser = updatedUsersMap.get(code);
        if (!existingUser) {
          newUsersCount++;
          updatedUsersMap.set(code, {
            studentCode: code,
            uid: null,
            email: `${code.toLowerCase()}@actvn.edu.vn`,
            fullName: row.fullName,
            className: row.className,
            role: 'student',
            promotedBy: null,
            updatedAt: now,
          });
        } else {
          updatedUsersMap.set(code, {
            ...existingUser,
            fullName: row.fullName,
            className: row.className,
            updatedAt: now,
          });
        }
      }

      setUsers(Array.from(updatedUsersMap.values()));
      setParticipations(Array.from(updatedParticipationsMap.values()));
      return { savedCount: validAttendedRows.length, newUsersCount };
    }

    const CHUNK_SIZE = 200;
    try {
      for (let i = 0; i < validAttendedRows.length; i += CHUNK_SIZE) {
        const chunk = validAttendedRows.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);

        for (const row of chunk) {
          const code = normalizeStudentCode(row.studentCode);
          const partId = `${eventId}_${code}`;
          const partRef = doc(db, 'participations', partId);

          batch.set(partRef, {
            eventId,
            semesterId: targetEvent.semesterId,
            studentCode: code,
            fullName: row.fullName.slice(0, 120),
            className: row.className.slice(0, 50),
            note: (row.note || '').slice(0, 500),
            source: 'excel_import',
            status: 'approved',
            checkInPhotoPath: null,
            checkInAt: null,
            checkOutPhotoPath: null,
            checkOutAt: null,
            reviewedBy: adminCode,
            reviewedAt: serverTimestamp(),
          });

          const userRef = doc(db, 'users', code);
          const existingUser = existingUsersByCode.get(code);

          if (!existingUser) {
            newUsersCount++;
            batch.set(userRef, {
              uid: null,
              email: `${code.toLowerCase()}@actvn.edu.vn`,
              fullName: row.fullName.slice(0, 120),
              className: row.className.slice(0, 50),
              role: 'student',
              promotedBy: null,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.update(userRef, {
              fullName: row.fullName.slice(0, 120),
              className: row.className.slice(0, 50),
              updatedAt: serverTimestamp(),
            });
          }
        }

        await batch.commit();
      }

      return { savedCount: validAttendedRows.length, newUsersCount };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'participations');
    }
  };

  const upsertManualParticipation = async (params: {
    eventId: string;
    studentCode: string;
    fullName: string;
    className: string;
    note: string;
  }) => {
    const targetEvent = events.find((e) => e.id === params.eventId);
    if (!targetEvent) throw new Error('Không tìm thấy sự kiện.');

    const code = normalizeStudentCode(params.studentCode);
    const cleanName = params.fullName.trim().slice(0, 120);
    const cleanClass = params.className.trim().toUpperCase().slice(0, 50);
    const cleanNote = params.note.trim().slice(0, 500);
    const partId = `${params.eventId}_${code}`;
    const adminCode = currentUser?.studentCode || 'ADMIN';

    if (isDemoMode) {
      const now = new Date();
      setParticipations((prev) => {
        const filtered = prev.filter((p) => p.id !== partId);
        return [
          {
            id: partId,
            eventId: params.eventId,
            semesterId: targetEvent.semesterId,
            studentCode: code,
            fullName: cleanName,
            className: cleanClass,
            note: cleanNote,
            source: 'manual',
            status: 'approved',
            checkInPhotoPath: null,
            checkInAt: null,
            checkOutPhotoPath: null,
            checkOutAt: null,
            reviewedBy: adminCode,
            reviewedAt: now,
          },
          ...filtered,
        ];
      });

      setUsers((prev) => {
        const exists = prev.some((u) => u.studentCode === code);
        if (exists) return prev;
        return [
          ...prev,
          {
            studentCode: code,
            uid: null,
            email: `${code.toLowerCase()}@actvn.edu.vn`,
            fullName: cleanName,
            className: cleanClass,
            role: 'student',
            promotedBy: null,
            updatedAt: now,
          },
        ];
      });
      return;
    }

    try {
      const batch = writeBatch(db);
      const partRef = doc(db, 'participations', partId);
      batch.set(partRef, {
        eventId: params.eventId,
        semesterId: targetEvent.semesterId,
        studentCode: code,
        fullName: cleanName,
        className: cleanClass,
        note: cleanNote,
        source: 'manual',
        status: 'approved',
        checkInPhotoPath: null,
        checkInAt: null,
        checkOutPhotoPath: null,
        checkOutAt: null,
        reviewedBy: adminCode,
        reviewedAt: serverTimestamp(),
      });

      const existingUser = users.find((u) => u.studentCode === code);
      if (!existingUser) {
        batch.set(doc(db, 'users', code), {
          uid: null,
          email: `${code.toLowerCase()}@actvn.edu.vn`,
          fullName: cleanName,
          className: cleanClass,
          role: 'student',
          promotedBy: null,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `participations/${partId}`);
    }
  };

  const removeParticipation = async (eventId: string, studentCode: string) => {
    const code = normalizeStudentCode(studentCode);
    const partId = `${eventId}_${code}`;

    if (isDemoMode) {
      setParticipations((prev) => prev.filter((p) => p.id !== partId));
      return;
    }

    try {
      await deleteDoc(doc(db, 'participations', partId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `participations/${partId}`);
    }
  };

  const toggleUserAdminRole = async (targetStudentCode: string, nextRole: UserRole) => {
    if (!currentUser) throw new Error('Chưa đăng nhập.');
    const guard = canAdminToggleRole(currentUser.studentCode, targetStudentCode);
    if (!guard.allowed) {
      throw new Error(guard.reason || 'Không thể thay đổi quyền của tài khoản này.');
    }

    const code = normalizeStudentCode(targetStudentCode);
    const promotedByVal = nextRole === 'admin' ? currentUser.studentCode : null;

    if (isDemoMode) {
      setUsers((prev) =>
        prev.map((u) =>
          u.studentCode === code
            ? {
                ...u,
                role: nextRole,
                promotedBy: promotedByVal,
                updatedAt: new Date(),
              }
            : u
        )
      );
      return;
    }

    try {
      await updateDoc(doc(db, 'users', code), {
        role: nextRole,
        promotedBy: promotedByVal,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${code}`);
    }
  };

  return (
    <AppContext.Provider
      value={{
        authReady,
        isDemoMode,
        currentUser,
        unverifiedGateUser,
        onboardingPending,
        authError,
        clearAuthError: () => setAuthError(null),
        viewMode,
        setViewMode,
        semesters,
        selectedSemesterId,
        setSelectedSemesterId,
        events,
        users,
        participations,
        loginWithEmailPassword,
        registerWithEmailPassword,
        checkEmailVerificationNow,
        resendVerificationEmail,
        sendPasswordResetLink,
        changePasswordOnWeb,
        logout,
        completeFirstTimeProfile,
        createSemester,
        setCurrentSemester,
        createEvent,
        updateEvent,
        deleteEvent,
        finalizeEvent,
        importExcelParticipations,
        upsertManualParticipation,
        removeParticipation,
        toggleUserAdminRole,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return ctx;
}
