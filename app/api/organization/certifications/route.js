import { NextResponse } from 'next/server';
import {
  requireOrgUser,
  checkOrgCsrf,
  readOrgJsonBody,
  handleOrgError,
} from '../../../../lib/orgRouteHelpers.js';
import {
  listMySkillsAndCertifications,
  addMyCertification,
  deleteMyCertification,
} from '../../../../lib/orgLifecycleService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireOrgUser(request);
  if (errorResponse) return errorResponse;

  try {
    const data = await listMySkillsAndCertifications(user);
    return NextResponse.json({ certifications: data.certifications });
  } catch (error) {
    return handleOrgError(error, 'Certifications lookup');
  }
}

export async function POST(request) {
  const csrfError = checkOrgCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireOrgUser(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readOrgJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const certification = await addMyCertification(user, body, request);
    return NextResponse.json({ certification }, { status: 201 });
  } catch (error) {
    return handleOrgError(error, 'Add certification');
  }
}

export async function DELETE(request) {
  const csrfError = checkOrgCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireOrgUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') || '';
    const result = await deleteMyCertification(user, id, request);
    return NextResponse.json(result);
  } catch (error) {
    return handleOrgError(error, 'Delete certification');
  }
}
