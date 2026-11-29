import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CloudinaryMedia } from './modules/media/cloudinary.storage.js';
import { InvalidVideoError, InvalidVideoUploadTicketError } from './modules/media/media.storage.js';
import { prepareVideoInput } from './modules/media/video-upload.dto.js';

test('direct video upload confirms only the original editor, file size and video asset', async (context) => {
  const bytes = 100 * 1024 * 1024;
  assert.equal(prepareVideoInput.safeParse({ bytes }).success, true);
  assert.equal(prepareVideoInput.safeParse({ bytes: bytes + 1 }).success, false);
  const storage = new CloudinaryMedia({ cloudName: 'demo', apiKey: 'test', apiSecret: 'test-only' });
  const { endpoint, fields, ticket } = storage.prepareVideoUpload(3, bytes);
  assert.equal(endpoint, 'https://api.cloudinary.com/v1_1/demo/video/upload');
  assert.equal(fields.overwrite, 'false');
  assert.equal(fields.allowed_formats, 'mp4');
  let actualBytes = bytes;
  const upstream = context.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(
      url,
      'https://api.cloudinary.com/v1_1/demo/resources/video/upload/' +
        encodeURIComponent(fields.public_id) +
        '?media_metadata=true',
    );
    return Response.json({
      public_id: fields.public_id,
      format: 'mp4',
      resource_type: 'video',
      duration: 12.5,
      width: 1280,
      height: 720,
      bytes: actualBytes,
    });
  });
  await assert.rejects(storage.confirmVideoUpload(7, ticket), InvalidVideoUploadTicketError);
  await assert.rejects(storage.confirmVideoUpload(3, { ...ticket, bytes: bytes - 1 }), InvalidVideoUploadTicketError);
  assert.equal(upstream.mock.callCount(), 0);
  assert.deepEqual(await storage.confirmVideoUpload(3, ticket), {
    url: `/uploads/cloud/${ticket.id}.mp4`,
    duration: 12.5,
  });
  actualBytes++;
  await assert.rejects(storage.confirmVideoUpload(3, ticket), InvalidVideoError);
});
