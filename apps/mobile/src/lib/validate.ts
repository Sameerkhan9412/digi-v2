/** A deliberately loose check: the server does the strict validation. */
export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export interface EnquiryInput {
  name: string;
  email: string;
  message: string;
}

/** What is wrong with an enquiry, by field. Empty when it can be sent. */
export function enquiryErrors(input: EnquiryInput): Partial<Record<keyof EnquiryInput, string>> {
  const errors: Partial<Record<keyof EnquiryInput, string>> = {};
  if (!input.name.trim()) errors.name = 'Enter your name.';
  if (!isEmail(input.email)) errors.email = 'Enter a valid email address.';
  if (input.message.trim().length < 10) {
    errors.message = 'Tell the supplier what you need (at least 10 characters).';
  }
  return errors;
}

export interface RequirementInput {
  title: string;
  name: string;
  email: string;
}

export function requirementErrors(
  input: RequirementInput,
): Partial<Record<keyof RequirementInput, string>> {
  const errors: Partial<Record<keyof RequirementInput, string>> = {};
  if (input.title.trim().length < 3) errors.title = 'Say what you need (at least 3 characters).';
  if (!input.name.trim()) errors.name = 'Enter your name.';
  if (!isEmail(input.email)) errors.email = 'Enter a valid email address.';
  return errors;
}
