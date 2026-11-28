'use client';

import { MEDIA_RULES, type MediaPurpose } from '@digimart/shared';
import { useRef } from 'react';
import { ApiError, clientApi, unwrap } from './client-api';

type Signature = Awaited<ReturnType<typeof sign>>;

function sign(purpose: MediaPurpose) {
  return unwrap(clientApi.POST('/api/v1/media/sign', { body: { purpose } }));
}

/** Direct signed upload to Cloudinary with progress (files never pass through our servers). */
function uploadToCloudinary(
  file: File,
  signature: Signature,
  onProgress: (percent: number) => void,
): Promise<{ secure_url: string; public_id: string }> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', file);
    form.append('api_key', signature.apiKey);
    form.append('timestamp', String(signature.timestamp));
    form.append('folder', signature.folder);
    form.append('allowed_formats', signature.allowedFormats);
    form.append('signature', signature.signature);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', signature.uploadUrl);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText) as { secure_url: string; public_id: string });
      } else {
        reject(new Error(`${file.name} could not be uploaded. Check the file type and try again.`));
      }
    };
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'));
    xhr.send(form);
  });
}

export const extensionOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? '';

export function formatsFor(purpose: MediaPurpose): readonly string[] {
  if (purpose === 'audio') return MEDIA_RULES.AUDIO_FORMATS;
  return purpose === 'attachment' ? MEDIA_RULES.ATTACHMENT_FORMATS : MEDIA_RULES.IMAGE_FORMATS;
}

/** Client-side checks mirroring Cloudinary's: format and the 5 MB limit. */
export function validateFile(file: File, purpose: MediaPurpose): string | null {
  const formats = formatsFor(purpose);
  if (!formats.includes(extensionOf(file.name))) {
    return `${file.name}: use ${formats.join(', ').toUpperCase()}.`;
  }
  if (file.size > MEDIA_RULES.MAX_FILE_BYTES) return `${file.name} is larger than 5 MB.`;
  return null;
}

export function uploadErrorMessage(cause: unknown): string {
  if (cause instanceof ApiError && cause.code === 'MEDIA_UNAVAILABLE') {
    return 'Uploads are not available right now. Please try again later.';
  }
  return cause instanceof Error ? cause.message : 'Upload failed.';
}

/**
 * `upload(file, onProgress)` signs once (reusing the signature until a minute before it
 * expires) and uploads straight to Cloudinary.
 */
export function useCloudinaryUpload(purpose: MediaPurpose) {
  const signature = useRef<Signature | null>(null);
  return async (file: File, onProgress: (percent: number) => void) => {
    if (!signature.current || signature.current.expiresAt * 1000 < Date.now() + 60_000) {
      signature.current = await sign(purpose);
    }
    const result = await uploadToCloudinary(file, signature.current, onProgress);
    return { url: result.secure_url, publicId: result.public_id };
  };
}
