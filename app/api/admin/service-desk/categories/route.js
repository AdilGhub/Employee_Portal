import { NextResponse } from 'next/server';
import {
  requireSdDepartmentAdmin,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../../lib/serviceDeskHelpers.js';
import { listCategories, createCategory } from '../../../../../lib/serviceDeskAdminService.js';

export async function GET(request) {
  const { errorResponse } = await requireSdDepartmentAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const categories = await listCategories({
      department: searchParams.get('department') || null,
      includeInactive: true,
    });
    return NextResponse.json({ categories });
  } catch (error) {
    return handleSdError(error, 'List categories');
  }
}

export async function POST(request) {
  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireSdDepartmentAdmin(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readSdJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const category = await createCategory(user, body, request);
    return NextResponse.json({ category }, { status: 201 });
  } catch (error) {
    return handleSdError(error, 'Create category');
  }
}
