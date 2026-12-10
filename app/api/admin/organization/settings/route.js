import { NextResponse } from 'next/server';
import {
  requireOrgAdmin,
  checkOrgCsrf,
  readOrgJsonBody,
  handleOrgError,
} from '../../../../../lib/orgRouteHelpers.js';
import { getOrgSettings, updateOrgSettings } from '../../../../../lib/orgStructureService.js';

export async function GET(request) {
  const { errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const settings = await getOrgSettings();
    return NextResponse.json({ settings });
  } catch (error) {
    return handleOrgError(error, 'Get organization settings');
  }
}

export async function PATCH(request) {
  const csrfError = checkOrgCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readOrgJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const settings = await updateOrgSettings(user, body, request);
    return NextResponse.json({ settings });
  } catch (error) {
    return handleOrgError(error, 'Update organization settings');
  }
}
