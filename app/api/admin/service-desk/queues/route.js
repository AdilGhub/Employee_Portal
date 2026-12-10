import { NextResponse } from 'next/server';
import { requireSdDepartmentAdmin, handleSdError } from '../../../../../lib/serviceDeskHelpers.js';
import { listDepartmentQueue } from '../../../../../lib/serviceDeskTicketService.js';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const department = searchParams.get('department') || '';

  const { user, errorResponse } = await requireSdDepartmentAdmin(request, department);
  if (errorResponse) return errorResponse;

  try {
    const data = await listDepartmentQueue(user, department, {
      queue: searchParams.get('queue') || '',
      status: searchParams.get('status') || '',
      priority: searchParams.get('priority') || '',
      q: searchParams.get('q') || '',
      page: searchParams.get('page') || '1',
      pageSize: searchParams.get('pageSize') || '20',
    });
    return NextResponse.json(data);
  } catch (error) {
    return handleSdError(error, 'Department queue');
  }
}
