import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  collectAppealEvidencePublicIds,
  extractCloudinaryPublicIdFromUrl,
  isValidActvnPublicId,
} from './cloudinaryLifecycle';
import {
  buildAppealImageClearWrite,
  buildEventMarkPurgedWrite,
  buildParticipationImageClearWrite,
  chunkItems,
  CLOUDINARY_BATCH_SIZE,
  collectPublicIdsFromDocs,
  FIRESTORE_BATCH_SIZE,
  FirestoreRestDocument,
  hasAppealImageData,
  hasParticipationImageData,
  isEventEligibleForImagePurge,
  verifyCronAuthorizationHeader,
} from '../../api/cron/purge-expired-images';
import { extractBearerToken, normalizeDeleteEventIds } from '../../api/admin/delete-event';

test('extractCloudinaryPublicIdFromUrl parses versioned, transformed, and raw Cloudinary URLs safely', () => {
  assert.equal(
    extractCloudinaryPublicIdFromUrl(
      'https://res.cloudinary.com/demo-cloud/image/upload/v1733731200/actvn_events/ev_123/appeal_CT110159_1_1733731200_abc.jpg'
    ),
    'actvn_events/ev_123/appeal_CT110159_1_1733731200_abc'
  );

  assert.equal(
    extractCloudinaryPublicIdFromUrl(
      'https://res.cloudinary.com/demo-cloud/image/upload/w_240,c_limit,q_auto,f_auto/v1733731200/actvn_events/ev_99/CT110159_checkin_123.webp'
    ),
    'actvn_events/ev_99/CT110159_checkin_123'
  );

  // Reject non-Cloudinary URLs, non-actvn_events paths, and path traversal
  assert.equal(
    extractCloudinaryPublicIdFromUrl('https://example.com/image/upload/actvn_events/ev1/file.jpg'),
    null
  );
  assert.equal(
    extractCloudinaryPublicIdFromUrl(
      'https://res.cloudinary.com/demo-cloud/image/upload/v1/other_folder/file.jpg'
    ),
    null
  );
  assert.equal(
    extractCloudinaryPublicIdFromUrl(
      'https://res.cloudinary.com/demo-cloud/image/upload/v1/actvn_events/../secret/file.jpg'
    ),
    null
  );
  assert.equal(isValidActvnPublicId('actvn_events/ev1/../bad'), false);
});

test('collectAppealEvidencePublicIds merges publicIds, paths, and URL fallbacks with deduplication', () => {
  const result = collectAppealEvidencePublicIds({
    evidencePhotoPublicIds: ['actvn_events/ev1/appeal_CT110159_1_a'],
    evidencePhotoPaths: ['actvn_events/ev1/appeal_CT110159_1_a'],
    evidencePhotoUrls: [
      'https://res.cloudinary.com/demo/image/upload/v1/actvn_events/ev1/appeal_CT110159_1_a.jpg',
      'https://res.cloudinary.com/demo/image/upload/v2/actvn_events/ev1/appeal_CT110159_1_b.png',
    ],
  });

  assert.deepEqual(result, [
    'actvn_events/ev1/appeal_CT110159_1_a',
    'actvn_events/ev1/appeal_CT110159_1_b',
  ]);
});

test('verifyCronAuthorizationHeader enforces exact Bearer CRON_SECRET and fails closed when unset', () => {
  assert.equal(verifyCronAuthorizationHeader('Bearer super-secret-cron-token', 'super-secret-cron-token'), true);
  assert.equal(verifyCronAuthorizationHeader('Bearer wrong-token', 'super-secret-cron-token'), false);
  assert.equal(verifyCronAuthorizationHeader('Basic super-secret-cron-token', 'super-secret-cron-token'), false);
  assert.equal(verifyCronAuthorizationHeader(undefined, 'super-secret-cron-token'), false);
  assert.equal(verifyCronAuthorizationHeader('Bearer ', ''), false);
  assert.equal(verifyCronAuthorizationHeader('Bearer anything', undefined), false);
});

test('isEventEligibleForImagePurge only selects events where imagesPurgedAt is null or missing', () => {
  assert.equal(
    isEventEligibleForImagePurge({
      name: 'projects/p/databases/d/documents/events/ev1',
      fields: { imagesPurgedAt: { nullValue: null } },
    }),
    true
  );
  assert.equal(
    isEventEligibleForImagePurge({
      name: 'projects/p/databases/d/documents/events/ev2',
      fields: {},
    }),
    true
  );
  assert.equal(
    isEventEligibleForImagePurge({
      name: 'projects/p/databases/d/documents/events/ev3',
      fields: { imagesPurgedAt: { timestampValue: '2026-12-09T17:00:00Z' } },
    }),
    false
  );
});

test('cron purge write builders clear only image fields and preserve attendance/points/status', () => {
  const partWrite = buildParticipationImageClearWrite(
    'projects/p/databases/d/documents/participations/ev1_CT110159'
  ) as {
    update: { fields: Record<string, unknown> };
    updateMask: { fieldPaths: string[] };
  };
  assert.deepEqual(partWrite.updateMask.fieldPaths, [
    'checkInPhotoUrl',
    'checkInPhotoPublicId',
    'checkInPhotoPath',
    'checkOutPhotoUrl',
    'checkOutPhotoPublicId',
    'checkOutPhotoPath',
  ]);
  assert.equal(partWrite.updateMask.fieldPaths.includes('earnedPoints'), false);
  assert.equal(partWrite.updateMask.fieldPaths.includes('status'), false);

  const appealWrite = buildAppealImageClearWrite(
    'projects/p/databases/d/documents/appeals/ev1_CT110159_1'
  ) as {
    updateMask: { fieldPaths: string[] };
  };
  assert.deepEqual(appealWrite.updateMask.fieldPaths, [
    'evidencePhotoUrls',
    'evidencePhotoPublicIds',
    'evidencePhotoPaths',
  ]);
  assert.equal(appealWrite.updateMask.fieldPaths.includes('status'), false);

  const markWrite = buildEventMarkPurgedWrite(
    'projects/p/databases/d/documents/events/ev1'
  ) as {
    transform: { fieldTransforms: Array<{ fieldPath: string; setToServerValue: string }> };
  };
  assert.equal(markWrite.transform.fieldTransforms[0].fieldPath, 'imagesPurgedAt');
  assert.equal(markWrite.transform.fieldTransforms[0].setToServerValue, 'REQUEST_TIME');
});

test('collectPublicIdsFromDocs, image presence checks, and chunk sizes (100 / 400)', () => {
  const partDocs: FirestoreRestDocument[] = [
    {
      name: 'projects/p/databases/d/documents/participations/ev1_CT110159',
      fields: {
        checkInPhotoPublicId: { stringValue: 'actvn_events/ev1/CT110159_checkin_1' },
        checkOutPhotoUrl: {
          stringValue:
            'https://res.cloudinary.com/demo/image/upload/v9/actvn_events/ev1/CT110159_checkout_2.jpg',
        },
      },
    },
    {
      name: 'projects/p/databases/d/documents/participations/ev1_CT110160',
      fields: {
        checkInPhotoUrl: { nullValue: null },
      },
    },
  ];
  const appealDocs: FirestoreRestDocument[] = [
    {
      name: 'projects/p/databases/d/documents/appeals/ev1_CT110159_1',
      fields: {
        evidencePhotoPublicIds: {
          arrayValue: {
            values: [{ stringValue: 'actvn_events/ev1/appeal_CT110159_1_abc' }],
          },
        },
      },
    },
  ];

  assert.equal(hasParticipationImageData(partDocs[0].fields), true);
  assert.equal(hasParticipationImageData(partDocs[1].fields), false);
  assert.equal(hasAppealImageData(appealDocs[0].fields), true);
  assert.equal(hasAppealImageData({ evidencePhotoUrls: { arrayValue: { values: [] } } }), false);

  const collected = collectPublicIdsFromDocs(partDocs, appealDocs);
  assert.deepEqual(collected, [
    'actvn_events/ev1/CT110159_checkin_1',
    'actvn_events/ev1/CT110159_checkout_2',
    'actvn_events/ev1/appeal_CT110159_1_abc',
  ]);

  assert.equal(CLOUDINARY_BATCH_SIZE, 100);
  assert.equal(FIRESTORE_BATCH_SIZE, 400);
  const sample250 = Array.from({ length: 250 }, (_, i) => i);
  assert.deepEqual(
    chunkItems(sample250, CLOUDINARY_BATCH_SIZE).map((c) => c.length),
    [100, 100, 50]
  );
  const sample850 = Array.from({ length: 850 }, (_, i) => i);
  assert.deepEqual(
    chunkItems(sample850, FIRESTORE_BATCH_SIZE).map((c) => c.length),
    [400, 400, 50]
  );
});

test('normalizeDeleteEventIds validates and deduplicates IDs while blocking path traversal', () => {
  assert.deepEqual(normalizeDeleteEventIds({ eventIds: ['ev_1', 'ev_2', 'ev_1'] }), {
    ok: true,
    eventIds: ['ev_1', 'ev_2'],
  });
  assert.deepEqual(normalizeDeleteEventIds({ eventId: 'ev_single' }), {
    ok: true,
    eventIds: ['ev_single'],
  });
  assert.equal(normalizeDeleteEventIds({ eventIds: [] }).ok, false);
  assert.equal(normalizeDeleteEventIds({ eventIds: ['../users/CT110159'] }).ok, false);
  assert.equal(extractBearerToken('Bearer abcdef1234567890'), 'abcdef1234567890');
  assert.equal(extractBearerToken('Bearer short'), null);
});

test('vercel.json schedules /api/cron/purge-expired-images at 0 17 * * *', () => {
  const raw = fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8');
  const parsed = JSON.parse(raw) as { crons?: Array<{ path: string; schedule: string }> };
  assert.ok(Array.isArray(parsed.crons));
  assert.deepEqual(parsed.crons, [
    {
      path: '/api/cron/purge-expired-images',
      schedule: '0 17 * * *',
    },
  ]);
});
