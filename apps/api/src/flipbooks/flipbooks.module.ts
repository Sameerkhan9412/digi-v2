import { Module } from '@nestjs/common';
import { FlipbooksController, SellerFlipbookController } from './flipbooks.controller';
import { FlipbooksService } from './flipbooks.service';

/** Exporter flipbooks (ADR-0026). */
@Module({
  controllers: [FlipbooksController, SellerFlipbookController],
  providers: [FlipbooksService],
})
export class FlipbooksModule {}
