import { NextResponse } from 'next/server';
import { requireRole } from '../../../../../lib/session.js';
import { checkSdCsrf, handleSdError } from '../../../../../lib/serviceDeskHelpers.js';
import { runServiceDeskScheduler } from '../../../../../lib/serviceDeskTicketService.js';

export async function POST(request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');

  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    try {
      const result = await runServiceDeskScheduler(null);
      return NextResponse.json(result);
    } catch (error) {
      return handleSdError(error, 'Service Desk scheduler');
    }
  }

  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireRole(request, ['SUPER_ADMIN']);
  if (errorResponse) return errorResponse;

  try {
    const result = await runServiceDeskScheduler(user);
    return NextResponse.json(result);
  } catch (error) {
    return handleSdError(error, 'Service Desk scheduler');
  }
}
