import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES, type UserRole } from '@digimart/shared';
import { CompanyStatus, ProductStatus, RequirementStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';

/*
 * Moderation state machines (ADR-0012). Pure functions so the rules are unit-tested and the
 * same everywhere; services turn a `null` into INVALID_STATUS_TRANSITION.
 */

export type CompanyAction = 'approve' | 'reject' | 'suspend';
export type ProductAction = 'approve' | 'reject';
export type RequirementAction = 'approve' | 'close' | 'spam' | 'reopen';

const COMPANY: Record<CompanyAction, { from: CompanyStatus[]; to: CompanyStatus }> = {
  // Approving a rejected or suspended seller reinstates it.
  approve: {
    from: [CompanyStatus.PENDING, CompanyStatus.REJECTED, CompanyStatus.SUSPENDED],
    to: CompanyStatus.APPROVED,
  },
  // New applications are rejected; live sellers are suspended (their history is kept).
  reject: { from: [CompanyStatus.PENDING], to: CompanyStatus.REJECTED },
  suspend: { from: [CompanyStatus.APPROVED], to: CompanyStatus.SUSPENDED },
};

const PRODUCT: Record<ProductAction, { from: ProductStatus[]; to: ProductStatus }> = {
  // Drafts are the seller's own business until they publish.
  approve: { from: [ProductStatus.PENDING, ProductStatus.REJECTED], to: ProductStatus.ACTIVE },
  reject: { from: [ProductStatus.PENDING, ProductStatus.ACTIVE], to: ProductStatus.REJECTED },
};

const REQUIREMENT: Record<RequirementAction, { from: RequirementStatus[]; to: RequirementStatus }> =
  {
    approve: { from: [RequirementStatus.PENDING], to: RequirementStatus.OPEN },
    close: { from: [RequirementStatus.OPEN], to: RequirementStatus.CLOSED },
    spam: {
      from: [RequirementStatus.PENDING, RequirementStatus.OPEN, RequirementStatus.CLOSED],
      to: RequirementStatus.SPAM,
    },
    reopen: {
      from: [RequirementStatus.CLOSED, RequirementStatus.SPAM],
      to: RequirementStatus.OPEN,
    },
  };

function next<S extends string, A extends string>(
  table: Record<A, { from: S[]; to: S }>,
  current: S,
  action: A,
): S | null {
  const rule = table[action];
  return rule.from.includes(current) ? rule.to : null;
}

export const companyTransition = (current: CompanyStatus, action: CompanyAction) =>
  next(COMPANY, current, action);
export const productTransition = (current: ProductStatus, action: ProductAction) =>
  next(PRODUCT, current, action);
export const requirementTransition = (current: RequirementStatus, action: RequirementAction) =>
  next(REQUIREMENT, current, action);

export function invalidTransition(entity: string, current: string, action: string): AppException {
  return new AppException(
    ERROR_CODES.INVALID_STATUS_TRANSITION,
    `Cannot ${action} a ${entity} that is ${current.toLowerCase()}.`,
    HttpStatus.CONFLICT,
  );
}

/**
 * Role changes an admin may make. SELLER needs a company (the token carries its id); a company
 * owner cannot be made a BUYER (suspend the company instead); nobody changes their own role,
 * so there is always at least one admin left.
 */
export function assertRoleChange(input: {
  actorId: string;
  targetId: string;
  to: UserRole;
  hasCompany: boolean;
}): void {
  if (input.actorId === input.targetId) {
    throw new AppException(
      ERROR_CODES.ADMIN_SELF_ACTION,
      'You cannot change your own role. Ask another admin.',
      HttpStatus.FORBIDDEN,
    );
  }
  if (input.to === 'SELLER' && !input.hasCompany) {
    throw new AppException(
      ERROR_CODES.ROLE_CHANGE_NOT_ALLOWED,
      'Only users with a company can be sellers. They become sellers by onboarding.',
      HttpStatus.CONFLICT,
    );
  }
  if (input.to === 'BUYER' && input.hasCompany) {
    throw new AppException(
      ERROR_CODES.ROLE_CHANGE_NOT_ALLOWED,
      'This user owns a company. Suspend the company instead of removing the seller role.',
      HttpStatus.CONFLICT,
    );
  }
}

export function assertNotSelf(actorId: string, targetId: string, what: string): void {
  if (actorId === targetId) {
    throw new AppException(
      ERROR_CODES.ADMIN_SELF_ACTION,
      `You cannot ${what} your own account.`,
      HttpStatus.FORBIDDEN,
    );
  }
}

/** sortOrder for the nth item of a reordered list (gaps leave room for inserts). */
export const sortOrderAt = (index: number) => (index + 1) * 10;
