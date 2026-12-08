import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { databaseUnavailable } from '@/lib/database-error';

const PAGE_SIZE = 24;
const headers = { 'Cache-Control': 'private, no-store' };

/** The same sharing boundary as visiting another student's farm: published work only. */
export async function GET(request: Request) {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: 'Please log in.' }, { status: 401, headers });

    const url = new URL(request.url);
    const view = url.searchParams.get('view') || 'works';
    const rawOffset = url.searchParams.get('offset') || '0';
    if (!/^\d{1,6}$/.test(rawOffset) || Number(rawOffset) > 100000) {
      return NextResponse.json({ error: 'Invalid page.' }, { status: 400, headers });
    }
    const offset = Number(rawOffset);

    if (view === 'students') {
      const found = await prisma.user.findMany({
        where: { id: { not: user.id }, role: 'student', stories: { some: { status: 'published' } } },
        select: { username: true },
        orderBy: { username: 'asc' },
        skip: offset,
        take: PAGE_SIZE + 1,
      });
      return NextResponse.json({ students: found.slice(0, PAGE_SIZE), nextOffset: found.length > PAGE_SIZE ? offset + PAGE_SIZE : null }, { headers });
    }

    if (view !== 'works') return NextResponse.json({ error: 'Invalid view.' }, { status: 400, headers });
    const student = url.searchParams.get('student')?.trim();
    if (student && student.length > 100) return NextResponse.json({ error: 'Invalid student.' }, { status: 400, headers });
    const found = await prisma.story.findMany({
      where: { status: 'published', user: { is: { id: { not: user.id }, role: 'student', ...(student ? { username: student } : {}) } } },
      select: { id: true, title: true, content: true, canvas: true, updatedAt: true, user: { select: { username: true } } },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      skip: offset,
      take: PAGE_SIZE + 1,
    });
    const works = found.slice(0, PAGE_SIZE).map(s => ({
      id: s.id, title: s.title, content: s.content, updatedAt: s.updatedAt,
      workType: (s.canvas as { writingType?: string } | null)?.writingType === 'drama' ? 'drama' : 'story',
      author: s.user.username,
    }));
    return NextResponse.json({ works, nextOffset: found.length > PAGE_SIZE ? offset + PAGE_SIZE : null }, { headers });
  } catch (error) {
    console.error('Shared library read failed', error instanceof Error ? error.message : 'error');
    return NextResponse.json({ error: 'The library is temporarily unavailable.', ...(databaseUnavailable(error) ? { code: 'DATABASE_UNAVAILABLE' } : {}) }, { status: databaseUnavailable(error) ? 503 : 500, headers });
  }
}
