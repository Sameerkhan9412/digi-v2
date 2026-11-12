import { type ClientPlatform, type UserRole } from '@digimart/shared';

/** The authenticated principal attached to `req.user` by the JWT guard. */
export interface AuthUser {
  id: string;
  role: UserRole;
  companyId: string | null;
}

/** Where a sign-in or refresh came from: stored on the refresh token for "signed-in devices". */
export interface ClientContext {
  ip: string | null;
  userAgent: string | null;
}

export interface DeviceInfo extends ClientContext {
  deviceName: string | null;
  platform: ClientPlatform;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
