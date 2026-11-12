import { ERROR_CODES } from '@digimart/shared';
import { AppException } from './errors/app.exception';
import { maskEmail, maskPhone, shortName } from './mask';
import { toImage } from './media/images';
import { decodeCursor, encodeCursor, MAX_OFFSET, pageMeta, resolvePage } from './pagination';

describe('pagination', () => {
  it('round-trips opaque cursors', () => {
    expect(decodeCursor(encodeCursor(40))).toBe(40);
  });

  it('rejects tampered cursors with INVALID_CURSOR', () => {
    for (const bad of [
      'garbage',
      encodeCursor(-1),
      Buffer.from('{"o":"x"}').toString('base64url'),
      encodeCursor(MAX_OFFSET + 1),
    ]) {
      expect(() => decodeCursor(bad)).toThrow(AppException);
    }
    try {
      decodeCursor('garbage');
    } catch (error) {
      expect((error as AppException).code).toBe(ERROR_CODES.INVALID_CURSOR);
    }
  });

  it('accepts page numbers or cursors', () => {
    expect(resolvePage({ limit: 20 })).toEqual({ offset: 0, limit: 20, page: 1 });
    expect(resolvePage({ page: 3, limit: 20 })).toEqual({ offset: 40, limit: 20, page: 3 });
    expect(resolvePage({ cursor: encodeCursor(20), page: 9, limit: 20 })).toEqual({
      offset: 20,
      limit: 20,
      page: 2,
    });
  });

  it('builds meta with nextCursor until the last page', () => {
    const first = pageMeta(45, resolvePage({ limit: 20 }));
    expect(first).toMatchObject({ total: 45, page: 1, pageCount: 3 });
    expect(decodeCursor(first.nextCursor ?? '')).toBe(20);
    expect(pageMeta(45, resolvePage({ page: 3, limit: 20 })).nextCursor).toBeNull();
    expect(pageMeta(0, resolvePage({ limit: 20 }))).toMatchObject({
      pageCount: 1,
      nextCursor: null,
    });
  });

  it('caps deep pagination', () => {
    expect(resolvePage({ page: 100, limit: 50 }).offset).toBe(MAX_OFFSET);
    expect(pageMeta(1_000_000, resolvePage({ limit: 50 })).pageCount).toBe(
      Math.ceil((MAX_OFFSET + 50) / 50),
    );
  });
});

describe('toImage', () => {
  it('inserts Cloudinary transformations for each variant', () => {
    const image = toImage(
      'https://res.cloudinary.com/demo/image/upload/v1/products/abc.jpg',
      'CNC lathe',
    );
    expect(image.thumb).toBe(
      'https://res.cloudinary.com/demo/image/upload/c_fill,g_auto,w_200,h_200,f_auto,q_auto/v1/products/abc.jpg',
    );
    expect(image.card).toContain('/upload/c_fill,g_auto,w_480,h_480,f_auto,q_auto/v1/');
    expect(image.full).toContain('/upload/c_limit,w_1600,h_1600,f_auto,q_auto/v1/');
    expect(image.alt).toBe('CNC lathe');
  });

  it('leaves other hosts alone', () => {
    const image = toImage('https://cdn.example.com/a.png');
    expect(new Set([image.url, image.thumb, image.card, image.full]).size).toBe(1);
  });
});

describe('masking', () => {
  it('masks Indian phone numbers keeping the last two digits', () => {
    expect(maskPhone('+919876543210')).toBe('+91 98XXX XXX10');
    expect(maskPhone('9876543210')).toBe('98XXX XXX10');
    expect(maskPhone(null)).toBeNull();
  });

  it('masks emails', () => {
    expect(maskEmail('sales@surat-silk-mills.example')).toBe('s****@surat-silk-mills.example');
    expect(maskEmail('a@b.in')).toBe('a***@b.in');
  });

  it('shortens reviewer names', () => {
    expect(shortName('Priya Sharma')).toBe('Priya S.');
    expect(shortName('R. K. Gupta')).toBe('R. G.');
    expect(shortName(null)).toBe('Verified buyer');
  });
});
