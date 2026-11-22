import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES, type Me } from '@digimart/shared';
import { Prisma } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { PrismaService } from '../prisma/prisma.service';

/** Only the columns `/auth/me` returns (rule: select only what you return). */
export const meSelect = {
  id: true,
  name: true,
  email: true,
  emailVerified: true,
  phone: true,
  image: true,
  role: true,
  isBlocked: true,
  passwordHash: true,
  createdAt: true,
  company: { select: { id: true, name: true, slug: true, logo: true, isVerified: true } },
} satisfies Prisma.UserSelect;

export type MeRecord = Prisma.UserGetPayload<{ select: typeof meSelect }>;

export function toMe(user: MeRecord): Me {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified !== null,
    phone: user.phone,
    image: user.image,
    role: user.role,
    company: user.company,
    profileComplete: Boolean(user.name && user.phone),
    hasPassword: user.passwordHash !== null,
    createdAt: user.createdAt.toISOString(),
  };
}

export interface NewUserData {
  name?: string | null;
  image?: string | null;
  emailVerified?: Date | null;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<MeRecord> {
    const user = await this.prisma.user.findUnique({ where: { id }, select: meSelect });
    if (!user) {
      throw new AppException(
        ERROR_CODES.UNAUTHENTICATED,
        'Account not found. Please sign in again.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    return user;
  }

  /** Finds the account for an email or creates a BUYER account. Safe under concurrent sign-ins. */
  async findOrCreateByEmail(
    email: string,
    data: NewUserData,
  ): Promise<{ user: MeRecord; created: boolean }> {
    const existing = await this.prisma.user.findUnique({ where: { email }, select: meSelect });
    if (existing) return { user: existing, created: false };
    try {
      const user = await this.prisma.user.create({
        data: {
          email,
          name: data.name ?? null,
          image: data.image ?? null,
          emailVerified: data.emailVerified ?? null,
        },
        select: meSelect,
      });
      return { user, created: true };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const user = await this.prisma.user.findUniqueOrThrow({
          where: { email },
          select: meSelect,
        });
        return { user, created: false };
      }
      throw error;
    }
  }

  /** Records a successful sign-in and fills profile gaps (verified email, name/photo from Google). */
  async recordSignIn(user: MeRecord, fill: NewUserData): Promise<MeRecord> {
    const data: Prisma.UserUpdateInput = { lastLoginAt: new Date() };
    if (!user.emailVerified && fill.emailVerified) data.emailVerified = fill.emailVerified;
    if (!user.name && fill.name) data.name = fill.name;
    if (!user.image && fill.image) data.image = fill.image;
    return this.prisma.user.update({ where: { id: user.id }, data, select: meSelect });
  }

  async updateProfile(id: string, input: { name?: string; phone?: string }): Promise<MeRecord> {
    return this.prisma.user.update({
      where: { id },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.phone !== undefined && { phone: input.phone }),
      },
      select: meSelect,
    });
  }
}
