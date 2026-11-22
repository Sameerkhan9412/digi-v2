import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module';
import { AccessRevocationService } from './access-revocation.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GoogleAuthLibraryVerifier, GoogleIdTokenVerifier } from './google-id-token.verifier';
import { PasswordService } from './password.service';
import { OtpService } from './otp.service';
import { TokenService } from './token.service';

@Module({
  imports: [JwtModule.register({}), UsersModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AccessRevocationService,
    OtpService,
    PasswordService,
    TokenService,
    { provide: GoogleIdTokenVerifier, useClass: GoogleAuthLibraryVerifier },
  ],
  exports: [TokenService, AccessRevocationService],
})
export class AuthModule {}
