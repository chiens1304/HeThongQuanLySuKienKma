import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  StorageLike,
  classifyUserSearchInput,
  clearCachedFinalizedEvents,
  clearCachedSemesters,
  clearCachedStudentProfile,
  mergeAppealsByStatus,
  mergeEventsForSemester,
  mergeParticipationsForEvent,
  readCachedFinalizedEvents,
  readCachedSemesters,
  readCachedStudentProfile,
  writeCachedFinalizedEvents,
  writeCachedSemesters,
  writeCachedStudentProfile,
} from './firestoreQuotaCache';
import { AppealDoc, EventDoc, ParticipationDoc, SemesterDoc, UserDoc } from '../types/models';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

function makeEvent(id: string, semesterId: string, status: EventDoc['status']): EventDoc {
  return {
    id,
    title: `Sự kiện ${id}`,
    semesterId,
    eventDate: new Date('2026-03-01T08:00:00Z'),
    points: 5,
    description: '',
    status,
    isRegistrationOpen: status === 'upcoming',
    isCheckInOpen: status === 'ongoing',
    isCheckOutOpen: false,
    finalizedAt: status === 'finalized' ? new Date('2026-03-02T08:00:00Z') : null,
    imagesExpireAt: null,
    imagesPurgedAt: null,
    createdAt: new Date('2026-02-20T08:00:00Z'),
  };
}

describe('firestoreQuotaCache — sessionStorage TTL cache', () => {
  it('caches and restores student profile within TTL, and expires after TTL', () => {
    const storage = createMemoryStorage();
    const user: UserDoc = {
      studentCode: 'CT110159',
      uid: 'uid_123',
      email: 'ct110159@actvn.edu.vn',
      fullName: 'Trần Hoàng Bảo',
      className: 'CT7A',
      role: 'student',
      promotedBy: null,
      updatedAt: new Date('2026-03-01T00:00:00Z'),
    };

    const t0 = 1_700_000_000_000;
    writeCachedStudentProfile(user, t0, storage, 60_000);

    const hit = readCachedStudentProfile('ct110159', 'uid_123', t0 + 30_000, storage);
    assert.ok(hit);
    assert.equal(hit.studentCode, 'CT110159');
    assert.equal(hit.fullName, 'Trần Hoàng Bảo');

    // Mismatched UID must reject cache
    const wrongUid = readCachedStudentProfile('CT110159', 'uid_other', t0 + 30_000, storage);
    assert.equal(wrongUid, null);

    // Expired TTL must miss and evict
    const expired = readCachedStudentProfile('CT110159', 'uid_123', t0 + 61_000, storage);
    assert.equal(expired, null);
  });

  it('clears cached student profile immediately on logout / update', () => {
    const storage = createMemoryStorage();
    const user: UserDoc = {
      studentCode: 'DT070001',
      uid: 'uid_dt07',
      email: 'dt070001@actvn.edu.vn',
      fullName: 'Nguyễn Văn A',
      className: 'DT07',
      role: 'student',
      promotedBy: null,
      updatedAt: new Date(),
    };
    const t0 = 1_700_000_000_000;
    writeCachedStudentProfile(user, t0, storage, 60_000);
    clearCachedStudentProfile('DT070001', storage);
    assert.equal(readCachedStudentProfile('DT070001', 'uid_dt07', t0 + 1000, storage), null);
  });

  it('caches finalized events ONLY and never stores active upcoming/ongoing/reviewing events', () => {
    const storage = createMemoryStorage();
    const t0 = 1_700_000_000_000;
    const events: EventDoc[] = [
      makeEvent('e_active', 'sem1', 'ongoing'),
      makeEvent('e_upcoming', 'sem1', 'upcoming'),
      makeEvent('e_review', 'sem1', 'reviewing'),
      makeEvent('e_final', 'sem1', 'finalized'),
      makeEvent('e_other_sem', 'sem2', 'finalized'),
    ];

    writeCachedFinalizedEvents('sem1', events, t0, storage, 60_000);
    const cached = readCachedFinalizedEvents('sem1', t0 + 5_000, storage);
    assert.ok(cached);
    assert.deepEqual(
      cached.map((e) => e.id),
      ['e_final']
    );

    clearCachedFinalizedEvents('sem1', storage);
    assert.equal(readCachedFinalizedEvents('sem1', t0 + 5_000, storage), null);
  });

  it('caches and clears semesters list', () => {
    const storage = createMemoryStorage();
    const t0 = 1_700_000_000_000;
    const sems: SemesterDoc[] = [
      { id: 'sem1', name: 'HK1 2026', isCurrent: true, createdAt: new Date('2026-01-01T00:00:00Z') },
    ];
    writeCachedSemesters(sems, t0, storage, 60_000);
    const hit = readCachedSemesters(t0 + 1_000, storage);
    assert.ok(hit);
    assert.equal(hit.length, 1);
    assert.equal(hit[0].id, 'sem1');

    clearCachedSemesters(storage);
    assert.equal(readCachedSemesters(t0 + 1_000, storage), null);
  });
});

describe('firestoreQuotaCache — RAM merge helpers', () => {
  it('mergeEventsForSemester replaces target semester while preserving other cached semesters', () => {
    const existing = [
      makeEvent('e1', 'sem1', 'ongoing'),
      makeEvent('e2', 'sem2', 'finalized'),
    ];
    const fetched = [makeEvent('e1_new', 'sem1', 'upcoming')];
    const merged = mergeEventsForSemester(existing, 'sem1', fetched);
    assert.deepEqual(
      merged.map((e) => e.id).sort(),
      ['e1_new', 'e2']
    );
  });

  it('mergeParticipationsForEvent updates only the target eventId slice', () => {
    const p1 = { id: 'e1_CT1', eventId: 'e1', studentCode: 'CT1' } as ParticipationDoc;
    const p2 = { id: 'e2_CT1', eventId: 'e2', studentCode: 'CT1' } as ParticipationDoc;
    const p1Updated = { id: 'e1_CT2', eventId: 'e1', studentCode: 'CT2' } as ParticipationDoc;

    const merged = mergeParticipationsForEvent([p1, p2], 'e1', [p1Updated]);
    assert.deepEqual(
      merged.map((p) => p.id).sort(),
      ['e1_CT2', 'e2_CT1']
    );
  });

  it('mergeAppealsByStatus preserves processed appeals when pending realtime snapshot fires', () => {
    const pendingOld = { id: 'a1', status: 'pending' } as AppealDoc;
    const approvedHistory = { id: 'a2', status: 'approved' } as AppealDoc;
    const pendingNew = { id: 'a3', status: 'pending' } as AppealDoc;

    const merged = mergeAppealsByStatus([pendingOld, approvedHistory], 'pending', [pendingNew]);
    assert.deepEqual(
      merged.map((a) => a.id).sort(),
      ['a2', 'a3']
    );
  });
});

describe('firestoreQuotaCache — classifyUserSearchInput', () => {
  it('classifies exact student codes for 1-read getDoc lookup', () => {
    assert.deepEqual(classifyUserSearchInput(' dt070123 '), {
      mode: 'exact_student_code',
      studentCode: 'DT070123',
    });
    assert.deepEqual(classifyUserSearchInput('CT110159'), {
      mode: 'exact_student_code',
      studentCode: 'CT110159',
    });
  });

  it('classifies student code prefix for bounded documentId range query', () => {
    assert.deepEqual(classifyUserSearchInput('DT07'), {
      mode: 'student_code_prefix',
      prefix: 'DT07',
    });
  });

  it('classifies free text names as text_query and blank as empty', () => {
    assert.deepEqual(classifyUserSearchInput('Nguyễn Văn A'), {
      mode: 'text_query',
      query: 'nguyễn văn a',
    });
    assert.deepEqual(classifyUserSearchInput('   '), { mode: 'empty' });
  });
});
