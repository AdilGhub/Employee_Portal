import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { listCatalogCourses } from '../../../../lib/learningCourseService.js';
import { guardLearningPortal, handleLearningError } from '../../../../lib/learningRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const guard = await guardLearningPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const res = await listCatalogCourses(
      {
        employee: guard.user,
        search: searchParams.get('search') || '',
        category: searchParams.get('category') || '',
        difficulty: searchParams.get('difficulty') || '',
        courseType: searchParams.get('courseType') || '',
        language: searchParams.get('language') || '',
        mandatory: searchParams.get('mandatory') || '',
        sortBy: searchParams.get('sortBy') || 'newest',
        page: Number(searchParams.get('page') || 1),
        pageSize: Number(searchParams.get('pageSize') || 20),
      },
      prisma
    );
    return NextResponse.json(res);
  } catch (err) {
    return handleLearningError(err);
  }
}
