import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isSupportedReceiptMimeType,
  normalizeReceiptMimeType,
  analyzeReceiptWithGemini,
} from '../src/server/receiptAnalyzer';

describe('receiptAnalyzer', () => {
  it('normalizes image/jpg to image/jpeg and trims lowercase', () => {
    assert.equal(normalizeReceiptMimeType(' IMAGE/JPG '), 'image/jpeg');
    assert.equal(normalizeReceiptMimeType('Application/PDF'), 'application/pdf');
  });

  it('validates supported receipt MIME types strictly', () => {
    assert.equal(isSupportedReceiptMimeType('image/png'), true);
    assert.equal(isSupportedReceiptMimeType('image/jpeg'), true);
    assert.equal(isSupportedReceiptMimeType('image/jpg'), true);
    assert.equal(isSupportedReceiptMimeType('image/webp'), true);
    assert.equal(isSupportedReceiptMimeType('application/pdf'), true);
    assert.equal(isSupportedReceiptMimeType('text/html'), false);
    assert.equal(isSupportedReceiptMimeType('application/javascript'), false);
  });

  it('rejects requests when Gemini API key is not configured', async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevApi = process.env.API_KEY;
    const prevGoogle = process.env.GOOGLE_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.API_KEY;
    delete process.env.GOOGLE_API_KEY;

    try {
      await assert.rejects(
        () =>
          analyzeReceiptWithGemini({
            fileBase64: 'ZmFrZQ==',
            mimeType: 'image/png',
          }),
        (err: any) => err?.code === 'MISSING_API_KEY' && err?.statusCode === 503
      );
    } finally {
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
      if (prevApi !== undefined) process.env.API_KEY = prevApi;
      if (prevGoogle !== undefined) process.env.GOOGLE_API_KEY = prevGoogle;
    }
  });

  it('rejects unsupported MIME types, empty files, and >10MB payloads before calling Gemini', async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'dummy-test-key-for-validation-only';

    try {
      await assert.rejects(
        () =>
          analyzeReceiptWithGemini({
            fileBase64: 'ZmFrZQ==',
            mimeType: 'image/svg+xml',
          }),
        (err: any) => err?.code === 'UNSUPPORTED_MIME_TYPE' && err?.statusCode === 400
      );

      await assert.rejects(
        () =>
          analyzeReceiptWithGemini({
            fileBase64: 'data:image/png;base64,   ',
            mimeType: 'image/png',
          }),
        (err: any) => err?.code === 'EMPTY_FILE' && err?.statusCode === 400
      );

      const overTenMbBase64 = Buffer.alloc(10 * 1024 * 1024 + 32, 1).toString('base64');
      await assert.rejects(
        () =>
          analyzeReceiptWithGemini({
            fileBase64: overTenMbBase64,
            mimeType: 'application/pdf',
          }),
        (err: any) => err?.code === 'FILE_TOO_LARGE' && err?.statusCode === 413
      );
    } finally {
      if (prevGemini === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = prevGemini;
      }
    }
  });
});
