import { NextResponse } from 'next/server';
import { requireSdUser, handleSdError } from '../../../../lib/serviceDeskHelpers.js';
import { listCategories, listCatalogItems } from '../../../../lib/serviceDeskAdminService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const department = searchParams.get('department') || null;
    const [categories, items] = await Promise.all([
      listCategories({ department }),
      listCatalogItems({ department, actorRole: user.role }),
    ]);
    return NextResponse.json({ categories, items });
  } catch (error) {
    return handleSdError(error, 'Service catalogue lookup');
  }
}
