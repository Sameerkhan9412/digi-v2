import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { MEDIA_RULES, type ProductImagesImportJob, SELLER_RULES } from '@digimart/shared';
import { CloudinaryRequestError, cloudinaryUploadFromUrl } from '@digimart/shared/server';
import { UnrecoverableError } from 'bullmq';
import { ENV, type WorkerEnv } from '../config/env';
import { NotificationDispatcher } from '../notifications/dispatcher';
import { PrismaService } from '../prisma/prisma.service';

export interface ProductImagesImportResult {
  added: number;
  failed: number;
}

/**
 * Photo links from a bulk upload (ADR-0025). For each link Cloudinary is asked to fetch the
 * image into the seller's folder, then the product gets an image row, appended after the photos
 * it already has. Our servers never connect to the seller's address: Cloudinary does.
 *
 * Safe to retry: the Cloudinary public id comes from the link, so an image that already
 * arrived is skipped, not added twice. A link Cloudinary refuses (not an image, not found, too
 * large) is not retried; the seller is told in-app at the end. A passing fault (network, 5xx)
 * throws so BullMQ retries the whole job.
 */
@Injectable()
export class ProductImageImporter {
  private readonly logger = new Logger(ProductImageImporter.name);

  constructor(
    @Inject(ENV) private readonly env: WorkerEnv,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationDispatcher,
  ) {}

  /** Folder the API also treats as the company's own (see MediaService.ownedPrefixes). */
  folder(companyId: string): string {
    const root = this.env.CLOUDINARY_FOLDER ?? `digimart360/${this.env.APP_ENV}`;
    return `${root}/companies/${companyId}/products`;
  }

  publicIdFor(companyId: string, url: string): string {
    return `${this.folder(companyId)}/${createHash('sha1').update(url).digest('hex').slice(0, 20)}`;
  }

  async run(
    data: ProductImagesImportJob,
    fetchImpl: typeof fetch = fetch,
  ): Promise<ProductImagesImportResult> {
    if (
      typeof data?.productId !== 'string' ||
      typeof data.companyId !== 'string' ||
      typeof data.userId !== 'string' ||
      !Array.isArray(data.urls) ||
      data.urls.some((url) => typeof url !== 'string')
    ) {
      throw new UnrecoverableError('Malformed product.images-import job');
    }
    const {
      CLOUDINARY_CLOUD_NAME: cloudName,
      CLOUDINARY_API_KEY: apiKey,
      CLOUDINARY_API_SECRET: apiSecret,
    } = this.env;
    if (!cloudName || !apiKey || !apiSecret) {
      await this.tell(
        data,
        'Photo import is not available right now',
        'We could not import the photos from your upload because image storage is not set up. Add the photos by hand on the product page.',
      );
      throw new UnrecoverableError('Cloudinary credentials are not configured');
    }

    const product = await this.prisma.product.findFirst({
      where: { id: data.productId, companyId: data.companyId },
      select: { id: true, name: true, images: { select: { publicId: true, sortOrder: true } } },
    });
    // Deleted since the upload: nothing to attach the photos to.
    if (!product) return { added: 0, failed: 0 };

    const have = new Set(product.images.map((image) => image.publicId));
    let room = SELLER_RULES.MAX_PRODUCT_IMAGES - product.images.length;
    let sortOrder = product.images.reduce((max, image) => Math.max(max, image.sortOrder + 1), 0);
    let added = 0;
    let failed = 0;

    for (const url of data.urls) {
      const publicId = this.publicIdFor(data.companyId, url);
      if (have.has(publicId)) continue; // an earlier attempt already brought this one in
      if (room <= 0) {
        failed += 1;
        continue;
      }
      try {
        const uploaded = await cloudinaryUploadFromUrl(
          { cloudName, apiKey, apiSecret },
          {
            url,
            publicId,
            maxBytes: MEDIA_RULES.MAX_FILE_BYTES,
            formats: MEDIA_RULES.IMAGE_FORMATS,
          },
          fetchImpl,
        );
        await this.prisma.productImage.create({
          data: {
            productId: product.id,
            url: uploaded.secureUrl,
            publicId: uploaded.publicId,
            sortOrder,
          },
        });
        sortOrder += 1;
        room -= 1;
        added += 1;
      } catch (error) {
        if (!(error instanceof CloudinaryRequestError)) throw error;
        this.logger.warn(`Photo link refused for product ${product.id}: ${error.message}`);
        failed += 1;
      }
    }

    // Photos change what the listing looks like: let the search index pick the product up again.
    if (added > 0) {
      await this.prisma.product.update({
        where: { id: product.id },
        data: { updatedAt: new Date() },
      });
    }
    if (failed > 0) {
      const many = failed === 1 ? '1 photo link' : `${failed} photo links`;
      await this.tell(
        data,
        `Some photos could not be imported for “${product.name}”`,
        `${many} could not be added. Each link must be a public .jpg, .png or .webp image under 5 MB, and a product holds at most ${SELLER_RULES.MAX_PRODUCT_IMAGES} photos. You can add photos by hand on the product page.`,
      );
    }
    return { added, failed };
  }

  /** The job ran out of retries: tell the seller instead of leaving the photos missing silently. */
  async reportGiveUp(data: Partial<ProductImagesImportJob>): Promise<void> {
    if (typeof data.userId !== 'string') return;
    await this.tell(
      data as ProductImagesImportJob,
      'Photos from your upload could not be imported',
      'Something went wrong while fetching the photos from your upload. Add them by hand on the product page, or upload the file again with the photo links.',
    );
  }

  private async tell(data: ProductImagesImportJob, title: string, body: string): Promise<void> {
    await this.notifications
      .dispatch({
        userId: data.userId,
        type: 'SYSTEM',
        title,
        body,
        link: `/seller/products/${data.productId}`,
        inAppOnly: true,
      })
      .catch((error: Error) =>
        this.logger.warn(`Could not notify ${data.userId} about photos: ${error.message}`),
      );
  }
}
