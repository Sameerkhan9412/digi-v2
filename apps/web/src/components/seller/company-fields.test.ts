import { createCompanySchema, updateCompanySchema } from '@digimart/shared';
import { describe, expect, it } from 'vitest';
import { emptyDraft, errorsFrom, payloadFrom } from './company-fields';

describe('company form payload', () => {
  it('turns the draft into a valid onboarding payload', () => {
    const payload = payloadFrom(
      emptyDraft({
        name: '  Shree Ganesh Polymers ',
        city: 'Ahmedabad',
        state: 'Gujarat',
        yearEstablished: '2004',
        gstNumber: '24AAACS1234A1Z5',
        phone: '98250 12345',
        isExporter: true,
        exportCountries: 'UAE, Kenya, ,USA',
      }),
    );
    expect(payload).toMatchObject({
      name: 'Shree Ganesh Polymers',
      yearEstablished: 2004,
      exportCountries: ['UAE', 'Kenya', 'USA'],
      website: null,
      pincode: null,
    });
    expect(createCompanySchema.safeParse(payload).success).toBe(true);
  });

  it('clears optional fields with null and drops countries for non-exporters', () => {
    const payload = payloadFrom(
      emptyDraft({ name: 'Acme', city: 'Pune', state: 'Maharashtra', exportCountries: 'UAE' }),
    );
    expect(payload.exportCountries).toEqual([]);
    expect(payload.yearEstablished).toBeNull();
    expect(updateCompanySchema.safeParse(payload).success).toBe(true);
  });

  it('maps issue paths onto fields, first message wins', () => {
    expect(
      errorsFrom([
        { path: 'gstNumber', message: 'Bad GSTIN' },
        { path: 'gstNumber', message: 'Second' },
        { path: 'exportCountries.1', message: 'Too short' },
      ]),
    ).toEqual({ gstNumber: 'Bad GSTIN', exportCountries: 'Too short' });
  });
});
