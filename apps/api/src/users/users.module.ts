import { Module } from '@nestjs/common';
import { SearchModule } from '../search/search.module';
import { SavedController } from './saved.controller';
import { SavedService } from './saved.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [SearchModule],
  controllers: [UsersController, SavedController],
  providers: [UsersService, SavedService],
  exports: [UsersService],
})
export class UsersModule {}
