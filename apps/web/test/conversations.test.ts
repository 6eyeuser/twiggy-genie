import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, createTestApp, evalToken, hasData, type TestApp } from '../../server/test/helpers';

describe.skipIf(!hasData)('conversation history API', () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('lists, reads and deletes conversations, excludes __quota__, and truncates titles', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'veg', city: 'Mumbai' });
    const user = await app.services.resolveToken(token);
    expect(user).toBeTruthy();
    await app.services.saveAgentState(user!.id, 'conv-b', {}, [
      { role: 'user', content: 'Show me paneer biryani options near me right now please' },
      { role: 'assistant', content: 'Here are some options.' },
    ]);
    app.setNow('2026-06-15T14:31:00.000Z');
    await app.services.saveAgentState(user!.id, 'conv-a', {}, [
      { role: 'user', content: 'Add a masala dosa' },
      { role: 'assistant', content: 'Added.' },
    ]);
    await app.services.saveAgentState(user!.id, '__quota__', {}, [{ role: 'user', content: 'quota row' }]);

    const list = await api(app.baseUrl, 'GET', '/api/conversations', { token });
    expect(list.status).toBe(200);
    const ids = list.json.conversations.map((c: any) => c.id);
    expect(ids).toContain('conv-a');
    expect(ids).toContain('conv-b');
    expect(ids).not.toContain('__quota__');
    expect(list.json.conversations[0].id).toBe('conv-a'); // most recent first
    const convB = list.json.conversations.find((c: any) => c.id === 'conv-b');
    expect(convB.message_count).toBe(2);
    expect(convB.title.length).toBeLessThanOrEqual(40);
    expect(convB.title.endsWith('…')).toBe(true);
    const convA = list.json.conversations.find((c: any) => c.id === 'conv-a');
    expect(convA.title).toBe('Add a masala dosa');

    const one = await api(app.baseUrl, 'GET', '/api/conversations/conv-a', { token });
    expect(one.status).toBe(200);
    expect(one.json.messages).toHaveLength(2);
    expect(one.json.messages[0].content).toBe('Add a masala dosa');

    const quota = await api(app.baseUrl, 'GET', '/api/conversations/__quota__', { token });
    expect(quota.status).toBe(404);

    const del = await api(app.baseUrl, 'DELETE', '/api/conversations/conv-b', { token });
    expect(del.status).toBe(200);
    const after = await api(app.baseUrl, 'GET', '/api/conversations', { token });
    expect(after.json.conversations.map((c: any) => c.id)).not.toContain('conv-b');
    expect(after.json.conversations.map((c: any) => c.id)).toContain('conv-a');

    const missing = await api(app.baseUrl, 'GET', '/api/conversations/conv-b', { token });
    expect(missing.json.messages).toHaveLength(0);
  });
});
