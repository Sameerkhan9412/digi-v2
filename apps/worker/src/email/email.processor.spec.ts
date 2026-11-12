import { JOB_NAMES } from '@digimart/shared';
import { UnrecoverableError } from 'bullmq';
import { renderEmailJob } from './email.processor';
import { escapeHtml } from './templates';

describe('renderEmailJob', () => {
  it('renders the OTP email with the code in subject, text and html', () => {
    const { to, email } = renderEmailJob(
      {
        name: JOB_NAMES.EMAIL_OTP,
        data: { to: 'priya@buyer.example', code: '042917', expiresInMinutes: 10 },
      },
      'http://localhost:3000',
    );
    expect(to).toBe('priya@buyer.example');
    expect(email.subject).toContain('042917');
    expect(email.text).toContain('042917');
    expect(email.text).toContain('10 minutes');
    expect(email.html).toContain('042917');
    expect(email.html).toContain('http://localhost:3000/logo.png');
  });

  it('rejects malformed and unknown jobs without retrying', () => {
    expect(() =>
      renderEmailJob({ name: JOB_NAMES.EMAIL_OTP, data: { to: 'a@b.in', code: '<script>' } }, 'x'),
    ).toThrow(UnrecoverableError);
    expect(() => renderEmailJob({ name: 'email.unknown', data: {} }, 'x')).toThrow(
      UnrecoverableError,
    );
  });
});

describe('escapeHtml', () => {
  it('escapes markup', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});
