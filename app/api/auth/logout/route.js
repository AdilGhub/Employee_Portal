import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  verifyAuthToken,
} from '../../../../lib/auth.js';
import { writeAuditLog } from '../../../../lib/audit.js';
import { getClientIp, verifyCsrf } from '../../../../lib/security.js';

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const token = request.cookies?.get(SESSION_COOKIE_NAME)?.value;
  const decoded = verifyAuthToken(token);

  if (decoded?.jti && decoded?.sub) {
    await prisma.userSession.deleteMany({
      where: {
        OR: [
          { jti: decoded.jti },
          { employeeId: decoded.sub, expiresAt: { lte: new Date() } },
        ],
      },
    });

    await writeAuditLog({
      actorId: decoded.sub,
      action: 'AUTH_LOGOUT',
      module: 'auth',
      targetType: 'Employee',
      targetId: decoded.sub,
      ipAddress: getClientIp(request),
    });
  }

  const response = NextResponse.json({ message: 'Logged out successfully.' });
  response.cookies.set({
    ...getSessionCookieOptions(0),
    value: '',
  });
  return response;
}
