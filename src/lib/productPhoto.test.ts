/** @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest';
import { fittedSize, photoSizeError, resizeToWebp } from './productPhoto';

describe('product photo resize', () => {
  it('fits the long edge and refuses a file that is too big or too small', () => {
    expect(fittedSize(3200, 1600, 1600)).toEqual({ width: 1600, height: 800 });
    expect(fittedSize(900, 600, 1600)).toEqual({ width: 900, height: 600 });
    expect(photoSizeError(15 * 1024 * 1024 + 1, 1600, 900)).toMatch(/15 MB/);
    expect(photoSizeError(1000, 799, 400)).toMatch(/800 px/);
    expect(photoSizeError(1000, 800, 600)).toBeNull();
  });

  it('returns a WebP from the canvas', async () => {
    const blob = new Blob([new Uint8Array(120)], { type: 'image/webp' });
    vi.spyOn(document, 'createElement').mockImplementation(() => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: () => undefined }),
        toBlob: (callback: (value: Blob | null) => void) => callback(blob),
      };
      return canvas as unknown as HTMLCanvasElement;
    });
    const result = await resizeToWebp({ width: 2000, height: 1000 } as CanvasImageSource & { width: number; height: number }, 1600);
    expect(result.type).toBe('image/webp');
    expect(result.size).toBeLessThan(15 * 1024 * 1024);
  });
});
