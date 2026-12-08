import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { arcadeCardPacks, arcadeCards, arcadePhraseCards, arcadeProgressVersion, type ArcadeGameId } from '@/lib/arcade-cards';
import { arcadeGameIds, mazeCardPacks, mazeCards, type ArcadeUnlockedLevels } from '@/lib/backpack-cards';
import { databaseUnavailable } from '@/lib/database-error';
import { prisma } from '@/lib/prisma';
import { currentUser } from '@/lib/session';

const MAZE_CARD_EVENT = 'word_maze_card_collected';
const MAZE_COMPLETION_EVENT = 'word_maze_level_completed';
const ARCADE_CARD_EVENT = 'idea_arcade_card_collected';
const ARCADE_COMPLETION_EVENT = 'idea_arcade_level_completed';
const headers = { 'Cache-Control': 'private, no-store' };

function json(body: object, status = 200) {
    return NextResponse.json(body, { status, headers });
}

function eventId(namespace: string, userId: string, itemId: string) {
    const digest = createHash('sha256').update(JSON.stringify([userId, itemId])).digest('hex');
    return `${namespace}:${digest}`;
}

function arcadeCompletionId(userId: string, game: ArcadeGameId, level: number) {
    const version = arcadeProgressVersion[game];
    const item = version === 1 ? `${game}:${level}` : `${game}:v${version}:${level}`;
    return eventId('idea-arcade-completed', userId, item);
}

function highestUnlocked(completions: readonly string[], found: Set<string>) {
    const firstIncomplete = completions.findIndex(id => !found.has(id));
    return firstIncomplete === -1 ? completions.length - 1 : firstIncomplete;
}

async function backpackState(userId: string) {
    const mazeFinds = mazeCards.map(card => ({ cardId: card.id, eventId: eventId('idea-backpack', userId, card.id) }));
    const arcadeFinds = arcadeCards.map(card => ({ cardId: card.id, eventId: eventId('idea-backpack', userId, card.id) }));
    const mazeCompletions = mazeCardPacks.map(pack => eventId('idea-maze-completed', userId, pack.id));
    const arcadeCompletions = arcadeGameIds.map(game => ({
        game,
        ids: arcadeCardPacks[game].levels.map((_, level) => arcadeCompletionId(userId, game, level)),
    }));
    const events = await prisma.researchEvent.findMany({
        where: {
            userId,
            OR: [
                { type: MAZE_CARD_EVENT, id: { in: mazeFinds.map(card => card.eventId) } },
                { type: MAZE_COMPLETION_EVENT, id: { in: mazeCompletions } },
                { type: ARCADE_CARD_EVENT, id: { in: arcadeFinds.map(card => card.eventId) } },
                { type: ARCADE_COMPLETION_EVENT, id: { in: arcadeCompletions.flatMap(({ ids }) => ids) } },
            ],
        },
        select: { id: true },
    });
    const found = new Set(events.map(event => event.id));
    return {
        collectedIds: [...mazeFinds, ...arcadeFinds].filter(card => found.has(card.eventId)).map(card => card.cardId),
        unlockedLevel: highestUnlocked(mazeCompletions, found),
        arcadeUnlockedLevels: Object.fromEntries(arcadeCompletions.map(({ game, ids }) =>
            [game, highestUnlocked(ids, found)],
        )) as ArcadeUnlockedLevels,
    };
}

// Append-only IDs make overlapping or retried card and completion requests idempotent.
async function recordEvent(userId: string, id: string, type: string, payload: Record<string, string | number>) {
    await prisma.researchEvent.createMany({ data: { id, userId, type, payload }, skipDuplicates: true });
}

function backpackError(error: unknown) {
    const unavailable = databaseUnavailable(error);
    console.error('Idea Backpack request failed', error instanceof Error ? error.name : 'error');
    return json({
        error: 'My Package is temporarily unavailable. Please try again.',
        ...(unavailable ? { code: 'DATABASE_UNAVAILABLE' } : {}),
    }, unavailable ? 503 : 500);
}

export async function GET() {
    try {
        const user = await currentUser();
        if (!user) return json({ error: 'Please log in.' }, 401);
        if (user.role !== 'student') return json({ error: 'Student access required.' }, 403);
        return json(await backpackState(user.id));
    } catch (error) {
        return backpackError(error);
    }
}

export async function POST(request: Request) {
    try {
        const user = await currentUser();
        if (!user) return json({ error: 'Please log in.' }, 401);
        if (user.role !== 'student') return json({ error: 'Student access required.' }, 403);

        const body: unknown = await request.json().catch(() => null);
        if (!body || typeof body !== 'object' || ['id', 'completeLevel', 'completeArcadeLevel'].filter(key => key in body).length !== 1) {
            return json({ error: 'Choose a card or a game level.' }, 400);
        }

        if ('id' in body) {
            const cardId = typeof body.id === 'string' ? body.id : '';
            const mazeLevel = mazeCardPacks.findIndex(pack => pack.cards.some(card => card.id === cardId));
            const arcadeGame = arcadeGameIds.find(game => arcadeCardPacks[game].levels.some(level =>
                level.some(card => card.id === cardId),
            ));
            const phraseCard = arcadePhraseCards.some(card => card.id === cardId);
            if (mazeLevel < 0 && !arcadeGame && !phraseCard) return json({ error: 'This card could not be found.' }, 400);

            const state = await backpackState(user.id);
            if (mazeLevel > state.unlockedLevel) return json({ error: 'Finish the previous maze first.' }, 403);
            if (arcadeGame) {
                const level = arcadeCardPacks[arcadeGame].levels.findIndex(cards => cards.some(card => card.id === cardId));
                if (level > state.arcadeUnlockedLevels[arcadeGame]) {
                    return json({ error: 'Finish the previous level first.' }, 403);
                }
            }
            const type = mazeLevel >= 0 ? MAZE_CARD_EVENT : ARCADE_CARD_EVENT;
            await recordEvent(user.id, eventId('idea-backpack', user.id, cardId), type, { cardId });
        } else if ('completeLevel' in body) {
            const levelIndex = mazeCardPacks.findIndex(pack => pack.id === body.completeLevel);
            if (levelIndex < 0) return json({ error: 'This maze could not be found.' }, 400);
            const state = await backpackState(user.id);
            if (levelIndex > state.unlockedLevel) return json({ error: 'Finish the previous maze first.' }, 403);
            const level = mazeCardPacks[levelIndex];
            if (!level.cards.every(card => state.collectedIds.includes(card.id))) {
                return json({ error: 'Collect every card in this maze before finishing.' }, 409);
            }
            await recordEvent(user.id, eventId('idea-maze-completed', user.id, level.id), MAZE_COMPLETION_EVENT, { levelId: level.id });
        } else if ('completeArcadeLevel' in body) {
            const completion = body.completeArcadeLevel;
            if (!completion || typeof completion !== 'object' || !('game' in completion) || !('level' in completion)) {
                return json({ error: 'This game level could not be found.' }, 400);
            }
            const game = arcadeGameIds.find(id => id === completion.game);
            const level = completion.level;
            if (!game || typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level >= arcadeCardPacks[game].levels.length) {
                return json({ error: 'This game level could not be found.' }, 400);
            }
            const state = await backpackState(user.id);
            if (level > state.arcadeUnlockedLevels[game]) return json({ error: 'Finish the previous level first.' }, 403);
            if (!arcadeCardPacks[game].levels[level].every(card => state.collectedIds.includes(card.id))) {
                return json({ error: 'Collect every card in this level before finishing.' }, 409);
            }
            await recordEvent(user.id, arcadeCompletionId(user.id, game, level), ARCADE_COMPLETION_EVENT, { game, level, version: arcadeProgressVersion[game] });
        }
        return json(await backpackState(user.id));
    } catch (error) {
        return backpackError(error);
    }
}
