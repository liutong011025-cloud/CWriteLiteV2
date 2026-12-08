import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POST } from '../app/api/auth/route';
import { prisma } from '../lib/prisma';

function authRequest(body: Record<string, unknown>) {
    return new Request('http://localhost/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
}

test('student registration validates fields and rejects a taken username', async () => {
    const findUnique = prisma.user.findUnique;
    const create = prisma.user.create;
    const lookups: unknown[] = [];
    prisma.user.findUnique = (async (args: unknown) => {
        lookups.push(args);
        return { username: 'Existing student' };
    }) as typeof findUnique;
    prisma.user.create = (async () => {
        throw new Error('Invalid or duplicate registration must not create an account');
    }) as typeof create;
    try {
        const incomplete = await POST(authRequest({ action: 'register', role: 'student' }));
        assert.equal(incomplete.status, 400);
        assert.deepEqual(lookups, []);

        const duplicate = await POST(authRequest({
            action: 'register', role: 'student', name: 'Existing student',
            email: 'student@example.test', password: 'Example123',
        }));
        assert.equal(duplicate.status, 409);
        assert.deepEqual(await duplicate.json(), { error: 'This username is already taken.' });
        assert.deepEqual(lookups, [{ where: { username: 'Existing student' } }]);
    } finally {
        prisma.user.findUnique = findUnique;
        prisma.user.create = create;
    }
});

test('existing account login still validates credentials and looks up the username', async () => {
    const invalid = await POST(authRequest({ username: 'Existing user', password: '' }));
    assert.equal(invalid.status, 400);

    const findUnique = prisma.user.findUnique;
    const received: unknown[] = [];
    prisma.user.findUnique = (async (args: unknown) => {
        received.push(args);
        return null;
    }) as typeof findUnique;
    try {
        const response = await POST(authRequest({ username: 'Existing user', password: 'Example123' }));
        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), { error: 'Username or password is incorrect.' });
        assert.deepEqual(received, [{ where: { username: 'Existing user' } }]);
    } finally {
        prisma.user.findUnique = findUnique;
    }
});
