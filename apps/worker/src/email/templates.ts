/**
 * Transactional email templates. Table-based, inline-styled HTML for mail-client support,
 * plus a plain-text part. Colours are the AA-safe tokens from packages/ui (ADR-0006).
 * Upgrade path: React Email components when templates grow (Phase 1c).
 */
import { APP_NAME, APP_TAGLINE } from '@digimart/shared';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const C = {
  surface: '#E8EEF1',
  navy: '#003C48',
  muted: '#526B76',
  brand: '#007A4B',
  white: '#FFFFFF',
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout(webUrl: string, preheader: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${APP_NAME}</title></head>
<body style="margin:0;padding:0;background:${C.surface};font-family:Inter,Segoe UI,Arial,sans-serif;color:${C.navy}">
<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.surface};padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${C.white};border-radius:16px;padding:32px">
<tr><td style="padding-bottom:24px">
<a href="${escapeHtml(webUrl)}" style="text-decoration:none"><img src="${escapeHtml(webUrl)}/logo.png" width="160" alt="${APP_NAME}" style="display:block;border:0"></a>
</td></tr>
${body}
<tr><td style="padding-top:32px;border-top:1px solid ${C.surface};font-size:12px;line-height:18px;color:${C.muted}">
${APP_NAME} · ${APP_TAGLINE}<br>You received this email because someone used this address on ${APP_NAME}.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function otpEmail(params: {
  code: string;
  expiresInMinutes: number;
  webUrl: string;
}): RenderedEmail {
  const { code, expiresInMinutes, webUrl } = params;
  const safeCode = escapeHtml(code);
  return {
    subject: `${code} is your ${APP_NAME} sign-in code`,
    text: [
      `Your ${APP_NAME} sign-in code is ${code}.`,
      '',
      `It expires in ${expiresInMinutes} minutes. Never share this code with anyone, including ${APP_NAME} staff.`,
      '',
      'If you did not try to sign in, you can ignore this email.',
    ].join('\n'),
    html: layout(
      webUrl,
      `Your sign-in code is ${code}`,
      `<tr><td style="font-size:20px;line-height:28px;font-weight:600;padding-bottom:12px">Your sign-in code</td></tr>
<tr><td style="font-size:15px;line-height:22px;padding-bottom:20px">Enter this code to sign in to ${APP_NAME}. It expires in ${expiresInMinutes} minutes.</td></tr>
<tr><td align="center" style="padding:8px 0 24px">
<div style="display:inline-block;background:${C.surface};border-radius:12px;padding:16px 28px;font-size:32px;letter-spacing:10px;font-weight:700;color:${C.brand};font-family:Consolas,Menlo,monospace">${safeCode}</div>
</td></tr>
<tr><td style="font-size:13px;line-height:20px;color:${C.muted}">Never share this code with anyone, including ${APP_NAME} staff. If you did not try to sign in, you can ignore this email.</td></tr>`,
    ),
  };
}

/** Generic notification email: heading, body, optional label/value rows and a call to action. */
export function notificationEmail(params: {
  title: string;
  body: string;
  details?: [string, string][];
  ctaLabel?: string;
  /** Absolute URL for the button. */
  ctaUrl?: string | null;
  webUrl: string;
  /** Billing and account emails cannot be switched off; say so instead. */
  mandatory?: boolean;
  /** Overrides the subject (defaults to the title). */
  subject?: string;
}): RenderedEmail {
  const { title, body, details = [], ctaLabel = 'Open Digimart 360', ctaUrl, webUrl } = params;
  const footer = params.mandatory
    ? 'This is a service email about your account and is always sent.'
    : 'You can switch these emails off in your notification settings.';
  const rows = details
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 0;font-size:13px;color:${C.muted};width:40%">${escapeHtml(label)}</td><td style="padding:6px 0;font-size:14px;font-weight:600">${escapeHtml(value)}</td></tr>`,
    )
    .join('');
  return {
    subject: params.subject ?? title,
    text: [
      title,
      '',
      body,
      ...(details.length ? ['', ...details.map(([label, value]) => `${label}: ${value}`)] : []),
      ...(ctaUrl ? ['', `${ctaLabel}: ${ctaUrl}`] : []),
      '',
      'Manage email notifications in your account settings.',
    ].join('\n'),
    html: layout(
      webUrl,
      body,
      `<tr><td style="font-size:20px;line-height:28px;font-weight:600;padding-bottom:12px">${escapeHtml(title)}</td></tr>
<tr><td style="font-size:15px;line-height:22px;padding-bottom:16px;white-space:pre-line">${escapeHtml(body)}</td></tr>
${rows ? `<tr><td style="padding-bottom:16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>` : ''}
${
  ctaUrl
    ? `<tr><td style="padding:8px 0 16px"><a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:${C.brand};color:${C.white};text-decoration:none;font-weight:600;border-radius:12px;padding:12px 22px">${escapeHtml(ctaLabel)}</a></td></tr>`
    : ''
}
<tr><td style="font-size:12px;line-height:18px;color:${C.muted}">${footer}</td></tr>`,
    ),
  };
}
