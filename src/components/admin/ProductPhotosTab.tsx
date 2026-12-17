import { useRef, useState } from 'react';
import {
  PHOTO_FULL_EDGE,
  PHOTO_THUMB_EDGE,
  photoSizeError,
  resizeToWebp,
} from '../../lib/productPhoto';
import { guardMessage } from '../../lib/staffCopy';
import { supabase } from '../../lib/supabase';
import { FieldHint } from './ui/FieldHint';
import { InfoTip } from './ui/InfoTip';
import { Button } from './ui/primitives';

export interface ProductPhoto {
  id: string;
  role: string;
  storage_path: string;
  thumb_path: string;
  alt: string;
  width: number;
  height: number;
  sort_order: number;
  variant_id: string | null;
}

interface VariantChoice {
  id: string;
  sku: string;
  variant_label: string | null;
}

async function readImage(
  file: File,
): Promise<{ image: ImageBitmap; width: number; height: number }> {
  const image = await createImageBitmap(file);
  return { image, width: image.width, height: image.height };
}

export function ProductPhotosTab({
  productId,
  photos,
  variants,
  canWrite,
  onChanged,
}: {
  productId: string;
  photos: ProductPhoto[];
  variants: VariantChoice[];
  canWrite: boolean;
  onChanged: () => void;
}) {
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [pending, setPending] = useState<
    Array<{ file: File; alt: string; preview: string; variantId: string }>
  >([]);
  const fileInput = useRef<HTMLInputElement>(null);

  function publicUrl(path: string): string {
    return supabase?.storage.from('product-media').getPublicUrl(path).data.publicUrl ?? '';
  }

  async function stage(files: File[]) {
    const next = [];
    for (const file of files) {
      const preview = URL.createObjectURL(file);
      next.push({ file, alt: '', preview, variantId: '' });
    }
    setPending((current) => [...current, ...next]);
    setError('');
  }

  async function upload(index: number) {
    if (!supabase) return;
    const item = pending[index];
    if (!item) return;
    const alt = item.alt.trim();
    if (alt.length < 5 || alt.length > 125) {
      setError('Alt text must be 5 to 125 characters.');
      return;
    }
    setError('');
    setProgress('Reading the photo…');
    try {
      const decoded = await readImage(item.file);
      const sizeError = photoSizeError(item.file.size, decoded.width, decoded.height);
      if (sizeError) {
        setError(sizeError);
        setProgress('');
        decoded.image.close();
        return;
      }
      setProgress('Resizing…');
      const full = await resizeToWebp(decoded.image, PHOTO_FULL_EDGE);
      const thumb = await resizeToWebp(decoded.image, PHOTO_THUMB_EDGE);
      const fittedEdge = Math.max(decoded.width, decoded.height);
      const scale = fittedEdge > PHOTO_FULL_EDGE ? PHOTO_FULL_EDGE / fittedEdge : 1;
      const width = Math.max(1, Math.round(decoded.width * scale));
      const height = Math.max(1, Math.round(decoded.height * scale));
      decoded.image.close();
      const id = crypto.randomUUID();
      const storagePath = `products/${productId}/${id}.webp`;
      const thumbPath = `products/${productId}/${id}-thumb.webp`;
      setProgress('Uploading…');
      const fullUpload = await supabase.storage
        .from('product-media')
        .upload(storagePath, full, { contentType: 'image/webp' });
      if (fullUpload.error) throw new Error(fullUpload.error.message);
      const thumbUpload = await supabase.storage
        .from('product-media')
        .upload(thumbPath, thumb, { contentType: 'image/webp' });
      if (thumbUpload.error) throw new Error(thumbUpload.error.message);
      const sort = photos.reduce((max, photo) => Math.max(max, photo.sort_order), 0) + 10;
      const { error: insertError } = await supabase.from('product_media').insert({
        product_id: productId,
        variant_id: item.variantId || null,
        role: photos.some((photo) => photo.role === 'main' && !photo.variant_id)
          ? 'gallery'
          : 'main',
        storage_path: storagePath,
        thumb_path: thumbPath,
        alt,
        width,
        height,
        sort_order: sort,
      });
      if (insertError) throw new Error(insertError.message);
      URL.revokeObjectURL(item.preview);
      setPending((current) => current.filter((_, itemIndex) => itemIndex !== index));
      setProgress('');
      onChanged();
    } catch (uploadError) {
      setProgress('');
      setError(
        guardMessage(
          uploadError instanceof Error ? uploadError.message : 'That photo did not upload.',
        ),
      );
    }
  }

  async function setRole(photo: ProductPhoto, role: 'main' | 'hover') {
    if (!supabase || photo.variant_id) return;
    setError('');
    const { error: clearError } = await supabase
      .from('product_media')
      .update({ role: 'gallery' })
      .eq('product_id', productId)
      .eq('role', role)
      .is('variant_id', null);
    if (clearError) {
      setError(guardMessage(clearError.message));
      return;
    }
    const { error: updateError } = await supabase
      .from('product_media')
      .update({ role })
      .eq('id', photo.id);
    if (updateError) {
      setError(guardMessage(updateError.message));
      return;
    }
    onChanged();
  }

  async function move(photo: ProductPhoto, direction: -1 | 1) {
    if (!supabase) return;
    const ordered = [...photos].sort((a, b) => a.sort_order - b.sort_order);
    const index = ordered.findIndex((item) => item.id === photo.id);
    const swap = ordered[index + direction];
    if (!swap) return;
    await supabase.from('product_media').update({ sort_order: swap.sort_order }).eq('id', photo.id);
    await supabase.from('product_media').update({ sort_order: photo.sort_order }).eq('id', swap.id);
    onChanged();
  }

  async function remove(photo: ProductPhoto) {
    if (!supabase) return;
    setError('');
    const { error: deleteError } = await supabase.from('product_media').delete().eq('id', photo.id);
    if (deleteError) {
      setError(guardMessage(deleteError.message));
      return;
    }
    await supabase.storage.from('product-media').remove([photo.storage_path, photo.thumb_path]);
    onChanged();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1">
        <span className="text-sm font-semibold text-ink">Photos</span>
        <InfoTip helpKey="products.photos" />
      </div>
      <FieldHint helpKey="products.photos" />
      {canWrite && (
        <div
          className="rounded-2xl border border-dashed border-ink/20 p-6 text-sm"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void stage(Array.from(event.dataTransfer.files));
          }}
        >
          <p>Drop photos here</p>
          <Button
            type="button"
            variant="secondary"
            className="mt-3"
            onClick={() => fileInput.current?.click()}
          >
            Choose photos
          </Button>
          <p className="mt-2 text-ink-60">JPG, PNG or WebP, up to 15 MB</p>
          <input
            ref={fileInput}
            className="hidden"
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            multiple
            onChange={(event) => {
              void stage(Array.from(event.target.files ?? []));
              event.target.value = '';
            }}
          />
        </div>
      )}
      {pending.map((item, index) => (
        <div
          key={item.preview}
          className="grid gap-2 rounded-2xl border border-ink/10 p-3 sm:grid-cols-[96px_1fr]"
        >
          <img src={item.preview} alt="" className="h-24 w-24 rounded-xl object-contain" />
          <div className="space-y-2">
            <label className="block text-sm">
              Alt text
              <input
                className="mt-1 w-full rounded-xl border px-3 py-2"
                value={item.alt}
                onChange={(event) =>
                  setPending((current) =>
                    current.map((row, rowIndex) =>
                      rowIndex === index ? { ...row, alt: event.target.value } : row,
                    ),
                  )
                }
              />
            </label>
            <label className="block text-sm">
              Only for variant
              <select
                className="mt-1 w-full rounded-xl border px-3 py-2"
                value={item.variantId}
                onChange={(event) =>
                  setPending((current) =>
                    current.map((row, rowIndex) =>
                      rowIndex === index ? { ...row, variantId: event.target.value } : row,
                    ),
                  )
                }
              >
                <option value="">All variants</option>
                {variants.map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {variant.sku} {variant.variant_label ?? ''}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="rounded-full bg-leaf px-3 py-1 text-sm text-white"
              onClick={() => void upload(index)}
            >
              Upload
            </button>
          </div>
        </div>
      ))}
      {progress && <p className="text-sm text-ink-60">{progress}</p>}
      <ul className="space-y-3">
        {[...photos]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((photo) => (
            <li
              key={photo.id}
              className="grid gap-3 rounded-2xl border border-ink/10 p-3 sm:grid-cols-[96px_1fr]"
            >
              <img
                src={publicUrl(photo.thumb_path)}
                alt={photo.alt}
                width={photo.width}
                height={photo.height}
                loading="lazy"
                className="h-24 w-24 rounded-xl object-contain"
              />
              <div className="text-sm">
                <p className="font-semibold capitalize">
                  {photo.role}
                  {photo.variant_id ? ' · one variant' : ''}
                </p>
                <p>{photo.alt}</p>
                {canWrite && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {!photo.variant_id && (
                      <button
                        type="button"
                        className="rounded-full border px-2 py-1 text-xs"
                        onClick={() => void setRole(photo, 'main')}
                      >
                        Set main
                      </button>
                    )}
                    {!photo.variant_id && (
                      <button
                        type="button"
                        className="rounded-full border px-2 py-1 text-xs"
                        onClick={() => void setRole(photo, 'hover')}
                      >
                        Set hover
                      </button>
                    )}
                    <button
                      type="button"
                      className="rounded-full border px-2 py-1 text-xs"
                      onClick={() => void move(photo, -1)}
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      className="rounded-full border px-2 py-1 text-xs"
                      onClick={() => void move(photo, 1)}
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      className="rounded-full border px-2 py-1 text-xs"
                      onClick={() => void remove(photo)}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            </li>
          ))}
      </ul>
      {error && <p className="text-sm text-chilli">{error}</p>}
    </div>
  );
}
