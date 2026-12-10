import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { uploadLearningFile } from '../../../../lib/learningResourceService.js';
import { guardLearningPortal, handleLearningError } from '../../../../lib/learningRouteHelpers.js';

export async function POST(request) {
  const guard = await guardLearningPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const kind = String(formData.get('kind') || 'assignment');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ error: 'File is required.' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const res = await uploadLearningFile(
      {
        actor: guard.user,
        kind,
        fileName: file.name || 'learning-file',
        mimeType: file.type || 'application/octet-stream',
        buffer,
        ipAddress: guard.ipAddress,
      },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ asset: res.asset }, { status: 201 });
  } catch (err) {
    return handleLearningError(err);
  }
}
