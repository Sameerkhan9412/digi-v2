import { Injectable } from '@nestjs/common';
import { MessageKind } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Guests may enquire or post requirements before having an account. Once they sign in with
 * the same *verified* email, those records become theirs: buyerId is set, and the guest's
 * own messages (senderId null, kind TEXT) are attributed to them so they don't show as unread.
 * Called lazily from buyer-facing reads; cheap when there is nothing to claim.
 */
@Injectable()
export class GuestClaimService {
  constructor(private readonly prisma: PrismaService) {}

  async claim(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, emailVerified: true },
    });
    if (!user?.emailVerified) return;
    const email = user.email.toLowerCase();

    const enquiries = await this.prisma.enquiry.findMany({
      where: { buyerId: null, email, source: { in: ['MARKETPLACE', 'WEBSITE', 'BUY_LEAD'] } },
      select: { id: true },
    });
    const enquiryIds = enquiries.map((e) => e.id);
    if (enquiryIds.length === 0) {
      await this.prisma.requirement.updateMany({
        where: { buyerId: null, contactEmail: email },
        data: { buyerId: userId },
      });
      return;
    }
    await this.prisma.$transaction([
      this.prisma.message.updateMany({
        where: { enquiryId: { in: enquiryIds }, senderId: null, kind: MessageKind.TEXT },
        data: { senderId: userId },
      }),
      this.prisma.enquiry.updateMany({
        where: { id: { in: enquiryIds } },
        data: { buyerId: userId },
      }),
      this.prisma.requirement.updateMany({
        where: { buyerId: null, contactEmail: email },
        data: { buyerId: userId },
      }),
      this.prisma.quotation.updateMany({
        where: { buyerId: null, enquiryId: { in: enquiryIds } },
        data: { buyerId: userId },
      }),
    ]);
  }
}
