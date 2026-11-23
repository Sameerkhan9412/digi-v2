import { APP_NAME } from '@digimart/shared';

/**
 * Public contact and legal details shown on the About, Contact, Careers, Terms and Grievance
 * pages. Rows whose value is empty are hidden, so nothing is shown until it is real. Fill in
 * `legalName`, `phone`, `address` and the grievance officer's name before launch.
 */
export const COMPANY = {
  brand: APP_NAME,
  /** Registered legal entity, for example "Digimart 360 Private Limited". Used in the Terms. */
  legalName: '',
  supportEmail: 'support@digimart360.in',
  careersEmail: 'careers@digimart360.in',
  grievanceEmail: 'grievance@digimart360.in',
  phone: '',
  /** Registered office, on one line. */
  address: '',
  hours: 'Monday to Saturday, 10 am to 6 pm IST',
  grievanceOfficer: {
    name: '',
    designation: 'Grievance Officer',
  },
} as const;

export const TERMS_UPDATED = '22 November 2026';
export const GRIEVANCE_UPDATED = '22 November 2026';
