import { ERROR_CODES } from '@digimart/shared';
import { CompanyStatus, ProductStatus, RequirementStatus } from '@prisma/client';
import {
  assertNotSelf,
  assertRoleChange,
  companyTransition,
  productTransition,
  requirementTransition,
  sortOrderAt,
} from './admin-rules';

const codeOf = (fn: () => void): string | undefined => {
  try {
    fn();
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
};

describe('admin moderation rules', () => {
  it('approves pending, rejected and suspended companies', () => {
    for (const status of [CompanyStatus.PENDING, CompanyStatus.REJECTED, CompanyStatus.SUSPENDED]) {
      expect(companyTransition(status, 'approve')).toBe(CompanyStatus.APPROVED);
    }
    expect(companyTransition(CompanyStatus.APPROVED, 'approve')).toBeNull();
  });

  it('rejects only applications and suspends only live sellers', () => {
    expect(companyTransition(CompanyStatus.PENDING, 'reject')).toBe(CompanyStatus.REJECTED);
    expect(companyTransition(CompanyStatus.APPROVED, 'reject')).toBeNull();
    expect(companyTransition(CompanyStatus.APPROVED, 'suspend')).toBe(CompanyStatus.SUSPENDED);
    expect(companyTransition(CompanyStatus.PENDING, 'suspend')).toBeNull();
  });

  it('moderates published products but never drafts', () => {
    expect(productTransition(ProductStatus.PENDING, 'approve')).toBe(ProductStatus.ACTIVE);
    expect(productTransition(ProductStatus.REJECTED, 'approve')).toBe(ProductStatus.ACTIVE);
    expect(productTransition(ProductStatus.ACTIVE, 'reject')).toBe(ProductStatus.REJECTED);
    expect(productTransition(ProductStatus.DRAFT, 'approve')).toBeNull();
    expect(productTransition(ProductStatus.DRAFT, 'reject')).toBeNull();
    expect(productTransition(ProductStatus.ACTIVE, 'approve')).toBeNull();
  });

  it('runs the buy-lead lifecycle', () => {
    expect(requirementTransition(RequirementStatus.PENDING, 'approve')).toBe('OPEN');
    expect(requirementTransition(RequirementStatus.OPEN, 'approve')).toBeNull();
    expect(requirementTransition(RequirementStatus.OPEN, 'close')).toBe('CLOSED');
    expect(requirementTransition(RequirementStatus.PENDING, 'close')).toBeNull();
    expect(requirementTransition(RequirementStatus.PENDING, 'spam')).toBe('SPAM');
    expect(requirementTransition(RequirementStatus.SPAM, 'spam')).toBeNull();
    expect(requirementTransition(RequirementStatus.SPAM, 'reopen')).toBe('OPEN');
    expect(requirementTransition(RequirementStatus.OPEN, 'reopen')).toBeNull();
  });
});

describe('admin role rules', () => {
  const base = { actorId: 'a', targetId: 'b', hasCompany: false } as const;

  it('never lets admins change their own role or block themselves', () => {
    expect(codeOf(() => assertRoleChange({ ...base, targetId: 'a', to: 'BUYER' }))).toBe(
      ERROR_CODES.ADMIN_SELF_ACTION,
    );
    expect(codeOf(() => assertNotSelf('a', 'a', 'block'))).toBe(ERROR_CODES.ADMIN_SELF_ACTION);
    expect(codeOf(() => assertNotSelf('a', 'b', 'block'))).toBeUndefined();
  });

  it('ties the seller role to owning a company', () => {
    expect(codeOf(() => assertRoleChange({ ...base, to: 'SELLER' }))).toBe(
      ERROR_CODES.ROLE_CHANGE_NOT_ALLOWED,
    );
    expect(codeOf(() => assertRoleChange({ ...base, to: 'SELLER', hasCompany: true }))).toBe(
      undefined,
    );
    expect(codeOf(() => assertRoleChange({ ...base, to: 'BUYER', hasCompany: true }))).toBe(
      ERROR_CODES.ROLE_CHANGE_NOT_ALLOWED,
    );
    expect(codeOf(() => assertRoleChange({ ...base, to: 'ADMIN', hasCompany: true }))).toBe(
      undefined,
    );
  });

  it('spaces sort orders by ten', () => {
    expect([0, 1, 2].map(sortOrderAt)).toEqual([10, 20, 30]);
  });
});
