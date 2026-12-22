import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApplication as createNestApplication } from './app.js';
import { APP_CONFIG, type AppConfig } from './core/config/app-config.js';
import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { AUTH_REPOSITORY, type AuthRepository } from './modules/auth/auth.repository.js';
import type { Permission } from './modules/auth/identity.js';
import { NEWS_REPOSITORY, type News, type NewsRepository } from './modules/news/news.repository.js';
import { TICKER_REPOSITORY, type TickerRepository } from './modules/ticker/ticker.repository.js';
import { USERS_REPOSITORY, type UsersRepository } from './modules/users/users.repository.js';
import { AUDIT_REPOSITORY, type AuditEvent, type AuditRepository } from './modules/audit/audit.repository.js';
import { QuranPlaybackRepository } from './modules/quran/quran-playback.repository.js';

async function createApplication() {
  const app = await createNestApplication();
  const audit = app.get<AuditRepository>(AUDIT_REPOSITORY);
  const events: AuditEvent[] = [];
  audit.atomic = (run) => run();
  audit.append = async (entry) => {
    events.push({ ...entry, id: events.length + 1, occurredAt: new Date() });
  };
  audit.list = async (limit, before, action) => events.filter((event) =>
    (before === undefined || event.id < before) && (!action || event.action === action),
  ).reverse().slice(0, limit);
  return app;
}

test('the backend serves APIs and media routes, guards admin endpoints, and validates public inputs', async () => {
  const app = await createApplication();
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const config = app.get<AppConfig>(APP_CONFIG);
    for (const path of [
      '/',
      '/admin',
      '/admin.html',
      '/screen/main',
      '/screen.html',
      '/assets/admin.js',
      '/assets/screen.js',
    ]) {
      assert.equal((await fetch(base + path)).status, 404, path);
    }

    for (const route of ['news', 'settings', 'ticker', 'ticker/headlines', 'screens', 'video-schedules', 'users', 'audit']) {
      const result = await fetch(base + '/api/admin/' + route);
      assert.equal(result.status, 401, route);
      assert.equal(result.headers.get('cache-control'), 'no-store');
    }
    const upload = await fetch(base + '/api/admin/uploads/video', {
      method: 'POST',
      headers: { Origin: config.origin },
    });
    assert.equal(upload.status, 401);
    for (const path of ['video/direct', 'video/direct/complete']) {
      const direct = await fetch(base + '/api/admin/uploads/' + path, {
        method: 'POST',
        headers: { Origin: config.origin },
      });
      assert.equal(direct.status, 401, path);
    }

    const badOrigin = await fetch(base + '/api/auth/login', { method: 'POST' });
    assert.equal(badOrigin.status, 403);
    const badScreen = await fetch(base + '/api/screens/INVALID/feed');
    assert.equal(badScreen.status, 400);
    assert.equal((await fetch(base + '/uploads/cloud/bad')).status, 404);
  } finally {
    await app.close();
  }
});

test('the public Quran feed defaults to Main and reads Reception independently', async () => {
  const app = await createApplication();
  const quran = app.get(QuranPlaybackRepository);
  quran.current = async (screen = 'main') => ({
    id: screen, reciter: screen, surah: 'الفاتحة', audioUrl: 'https://cdn.mp3quran.net/001.mp3', controls: null,
  });
  try {
    await app.listen(0, '127.0.0.1');
    const base = (await app.getUrl()) + '/api/quran/playback';
    const [main, reception, invalid] = await Promise.all([
      fetch(base), fetch(base + '?screen=reception'), fetch(base + '?screen=unknown'),
    ]);
    assert.equal((await main.json()).playback.id, 'main');
    assert.equal((await reception.json()).playback.id, 'reception');
    assert.equal(invalid.status, 400);
  } finally {
    await app.close();
  }
});

test('Reception Firebase origins only get CORS for their display and Quran feeds', async () => {
  const app = await createApplication();
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    for (const origin of ['https://resiption-screen.web.app', 'https://resiption-screen.firebaseapp.com']) {
      const preflight = (path: string) => fetch(base + '/api/' + path, {
        method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'GET' },
      });
      for (const path of ['display?screen=reception', 'quran/playback?screen=reception']) {
        const response = await preflight(path);
        assert.equal(response.status, 204);
        assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
        assert.equal(response.headers.get('Access-Control-Allow-Credentials'), null);
      }
      for (const path of ['display?screen=main', 'admin/news?screen=reception']) {
        const response = await preflight(path);
        assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
      }
    }
  } finally {
    await app.close();
  }
});

test('editors need the exact news permission and admin-only routes stay restricted', async () => {
  const app = await createApplication();
  let permissions: Permission[] = ['news.create'];
  const csrf = 'a'.repeat(64);
  const csrfHash = createHash('sha256').update(csrf).digest('hex');
  const repository = app.get<AuthRepository>(AUTH_REPOSITORY);
  repository.session = async () => ({
    user: { id: 1, email: 'editor@example.invalid', role: 'editor', permissions },
    csrfHash,
  });
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const headers = {
      Cookie: 'union_session=' + 'b'.repeat(64),
      Origin: app.get<AppConfig>(APP_CONFIG).origin,
      'X-CSRF-Token': csrf,
      'Content-Type': 'application/json',
    };
    const call = async (route: string, method = 'GET') =>
      (
        await fetch(base + '/api/' + route, {
          method,
          headers,
          body: method === 'POST' || method === 'PUT' ? '{}' : undefined,
        })
      ).status;

    const me = await fetch(base + '/api/auth/me', { headers });
    assert.deepEqual((await me.json()).permissions, ['news.create']);
    assert.equal(await call('admin/news', 'POST'), 400);
    assert.equal(await call('admin/news/invalid', 'PUT'), 403);
    assert.equal(await call('admin/news/invalid', 'DELETE'), 403);
    assert.equal(await call('admin/news/invalid/archive', 'POST'), 403);
    assert.equal(await call('admin/uploads', 'POST'), 400);
    assert.equal(await call('admin/uploads/video', 'POST'), 400);
    assert.equal(await call('admin/uploads/video/direct', 'POST'), 400);
    for (const path of ['users', 'ticker', 'settings', 'screens', 'video-schedules']) {
      assert.equal(await call('admin/' + path), 403);
    }
    assert.equal(await call('admin/users/1/permissions', 'PUT'), 403);
    assert.equal(await call('admin/users/1/password', 'PUT'), 403);

    permissions = ['news.archive'];
    assert.equal(await call('admin/news', 'POST'), 403);
    assert.equal(await call('admin/news/invalid/archive', 'POST'), 400);
    assert.equal(await call('admin/news/invalid/restore', 'POST'), 400);
    assert.equal(await call('admin/uploads', 'POST'), 403);
    assert.equal(await call('admin/uploads/video', 'POST'), 403);
    assert.equal(await call('admin/uploads/video/direct', 'POST'), 403);
    assert.equal(await call('admin/uploads/video/direct/complete', 'POST'), 403);

    permissions = [];
    assert.equal(await call('admin/news'), 403);
  } finally {
    await app.close();
  }
});

test('an admin can grant and revoke ticker and audit access independently', async () => {
  const app = await createApplication();
  const adminToken = 'a'.repeat(64);
  const editorToken = 'b'.repeat(64);
  const csrf = 'c'.repeat(64);
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  const csrfHash = hash(csrf);
  let permissions: Permission[] = [];
  app.get<AuthRepository>(AUTH_REPOSITORY).session = async (sessionHash) => {
    const admin = sessionHash === hash(adminToken);
    return {
      user: admin
        ? { id: 1, email: 'admin@example.invalid', role: 'admin', permissions: [] }
        : { id: 2, email: 'editor@example.invalid', role: 'editor', permissions },
      csrfHash,
    };
  };
  app.get<UsersRepository>(USERS_REPOSITORY).setPermissions = async (id, grants) => {
    assert.equal(id, 2);
    permissions = grants;
    return true;
  };
  const article: News = {
    id: 1,
    title: 'Published union headline',
    body: 'Article body',
    source: '',
    category: 'union',
    status: 'published',
    imageUrl: null,
    videoUrl: null,
    slideSeconds: null,
    priority: 0,
    startsAt: null,
    endsAt: null,
    publishedAt: new Date('2026-01-01T00:00:00Z'),
    archivedAt: null,
  };
  const news = app.get<NewsRepository>(NEWS_REPOSITORY);
  const receptionArticle: News = {
    ...article, id: 3, title: 'Published national headline', category: 'national', screenKey: 'reception',
  };
  const eligible = [receptionArticle, { ...article, screenKey: 'main' }];
  news.listHeadlines = async () => eligible.map(({ id, title, startsAt, endsAt }) => ({ id, title, startsAt, endsAt }));
  news.headlines = async (ids) =>
    new Map(eligible.filter(({ id }) => ids.includes(id)).map(({ id, title }) => [id, title]));
  const ticker = app.get<TickerRepository>(TICKER_REPOSITORY);
  const original = { ticker: 'Original text', slideSeconds: 5, tickerNewsIds: null };
  const settings = new Map<string, Awaited<ReturnType<TickerRepository['settings']>>>();
  ticker.settings = async (screen = 'main') => settings.get(screen) ?? original;
  ticker.saveTicker = async ({ text, newsIds, showNow, immediateIds }, screen = 'main') => {
    settings.set(screen, { ...original, ticker: text, tickerNewsIds: newsIds, tickerShowNow: showNow, tickerImmediateIds: immediateIds });
  };

  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl() + '/api/';
    const origin = app.get<AppConfig>(APP_CONFIG).origin;
    const request = (token: string, path: string, input?: object, method = input ? 'PUT' : 'GET') =>
      fetch(base + path, {
        method,
        headers: {
          Cookie: 'union_session=' + token,
          Origin: origin,
          'X-CSRF-Token': csrf,
          'Content-Type': 'application/json',
        },
        body: input ? JSON.stringify(input) : undefined,
      });
    const grantPath = 'admin/users/2/permissions';
    const tickerPath = 'admin/ticker';
    const headlinePath = tickerPath + '/headlines';
    const update = { text: 'Updated fallback', newsIds: [1, 3], showNow: true };
    assert.equal((await request(editorToken, headlinePath)).status, 403);
    assert.equal((await request(editorToken, tickerPath, update)).status, 403);
    assert.equal((await request(adminToken, tickerPath)).status, 200);
    assert.equal((await request(adminToken, grantPath, { permissions: ['ticker.manage'] })).status, 204);

    const me = await request(editorToken, 'auth/me');
    assert.deepEqual((await me.json()).permissions, ['ticker.manage']);
    const headlines = await request(editorToken, headlinePath);
    assert.equal(headlines.status, 200);
    assert.deepEqual(await headlines.json(), [
      { id: 3, title: receptionArticle.title, startsAt: null, endsAt: null },
      { id: 1, title: article.title, startsAt: null, endsAt: null },
    ]);
    assert.equal((await request(editorToken, tickerPath, { ...update, newsIds: [2] })).status, 400);
    assert.equal((await request(editorToken, tickerPath + '?screen=both', update)).status, 204);
    assert.deepEqual(await (await request(editorToken, tickerPath)).json(), update);
    assert.deepEqual(await (await request(editorToken, tickerPath + '?screen=reception')).json(), update);

    const main = { text: 'Main bulletin', newsIds: [1] };
    assert.equal((await request(editorToken, tickerPath, { ...main, expected: update })).status, 204);
    const custom = { text: 'New bulletin', priority: 1 };
    const customPath = tickerPath + '/custom?screen=both';
    assert.equal((await request(editorToken, customPath, custom, 'POST')).status, 204);
    assert.equal((await request(editorToken, customPath, custom, 'POST')).status, 204);
    assert.equal((await request(editorToken, tickerPath, { ...main, expected: main })).status, 409);
    assert.equal((await request(editorToken, headlinePath + '?screen=both', { add: [3], remove: [], showNow: true }, 'POST')).status, 204);
    assert.deepEqual(await (await request(editorToken, tickerPath)).json(), {
      text: 'New bulletin •\nMain bulletin', newsIds: [1, 3], immediateIds: [3],
    });
    assert.deepEqual(await (await request(editorToken, tickerPath + '?screen=reception')).json(), {
      text: 'New bulletin •\nUpdated fallback', newsIds: [1, 3], showNow: true,
    });
    assert.equal((await request(editorToken, 'admin/news')).status, 403);
    assert.equal((await request(editorToken, 'admin/settings', { slideSeconds: 10 })).status, 403);
    assert.equal((await request(editorToken, grantPath, { permissions: [] })).status, 403);

    assert.equal((await request(adminToken, grantPath, { permissions: [] })).status, 204);
    assert.equal((await request(editorToken, tickerPath)).status, 403);
    assert.equal((await request(editorToken, tickerPath, update)).status, 403);
    assert.equal((await request(editorToken, customPath, custom, 'POST')).status, 403);

    const auditPath = 'admin/audit';
    assert.equal((await request(editorToken, auditPath)).status, 403);
    assert.equal((await request(adminToken, auditPath)).status, 200);
    assert.equal((await request(adminToken, grantPath, { permissions: ['audit.view'] })).status, 204);
    assert.equal((await request(editorToken, grantPath, { permissions: [] })).status, 403);
    assert.equal((await request(editorToken, tickerPath)).status, 403);
    assert.equal((await request(editorToken, auditPath + '?before=bad')).status, 400);
    const auditResponse = await request(editorToken, auditPath + '?action=ticker.update');
    assert.equal(auditResponse.status, 200);
    assert.equal(auditResponse.headers.get('cache-control'), 'no-store');
    const auditPage = await auditResponse.json();
    assert.equal(auditPage.events.length, 5);
    assert.equal(auditPage.events[0].actorEmail, 'editor@example.invalid');
    assert.equal(auditPage.events[0].action, 'ticker.update');
    const grants = await (await request(adminToken, auditPath + '?action=user.permissions')).json();
    assert.equal(grants.events[0].targetId, 2);
    assert.deepEqual(grants.events[0].permissions, ['audit.view']);
    assert.equal((await request(adminToken, grantPath, { permissions: [] })).status, 204);
    assert.equal((await request(editorToken, auditPath)).status, 403);
  } finally {
    await app.close();
  }
});

test('Firebase Hosting gets isolated cookies, exact-origin CORS and CSRF protection', async () => {
  const app = await createApplication();
  const repository = app.get<AuthRepository>(AUTH_REPOSITORY);
  const email = 'test-dashboard@example.invalid';
  const password = 'test-dashboard-password';
  const passwordHash = await bcrypt.hash(password, 4);
  let storedSession: string | undefined;
  let storedCsrf: string | undefined;
  repository.account = async () => ({ id: 1, passwordHash });
  repository.createSession = async (hash, _userId, csrfHash) => {
    storedSession = hash;
    storedCsrf = csrfHash;
    return true;
  };
  repository.session = async (hash) =>
    hash === storedSession && storedCsrf
      ? { user: { id: 1, email, role: 'admin', permissions: [] }, csrfHash: storedCsrf }
      : undefined;
  repository.removeSession = async (hash) => {
    if (hash === storedSession) storedSession = undefined;
  };

  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl() + '/api/auth';
    const origin = 'https://control-board-2d1be.web.app';
    const preflight = await fetch(`${base}/login`, {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), origin);
    assert.equal(preflight.headers.get('Access-Control-Allow-Credentials'), 'true');

    const login = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(login.status, 200);
    const cookies = login.headers.getSetCookie();
    assert.equal(cookies.length, 2);
    for (const cookie of cookies) {
      assert.match(cookie, /^__Host-dashboard_(session|csrf)=/);
      for (const attribute of ['Path=/', 'HttpOnly', 'Secure', 'Partitioned', 'SameSite=None']) {
        assert.ok(cookie.includes(attribute), attribute);
      }
    }
    const Cookie = cookies.map((cookie) => cookie.split(';', 1)[0]).join('; ');
    const foreign = await fetch(`${base}/me`, { headers: { Origin: origin + '.invalid', Cookie } });
    assert.equal(foreign.status, 401);
    assert.equal(foreign.headers.get('Access-Control-Allow-Origin'), null);
    const me = await fetch(`${base}/me`, { headers: { Origin: origin, Cookie } });
    assert.equal(me.status, 200);
    assert.equal(me.headers.get('Access-Control-Expose-Headers'), 'X-CSRF-Token');
    const csrf = me.headers.get('X-CSRF-Token');
    assert.match(csrf ?? '', /^[a-f0-9]{64}$/);
    const denied = await fetch(`${base}/logout`, { method: 'POST', headers: { Origin: origin, Cookie } });
    assert.equal(denied.status, 403);
    const logout = await fetch(`${base}/logout`, {
      method: 'POST', headers: { Origin: origin, Cookie, 'X-CSRF-Token': csrf! },
    });
    assert.equal(logout.status, 204);
    assert.equal(logout.headers.getSetCookie().length, 2);
    assert.equal((await fetch(`${base}/me`, { headers: { Origin: origin, Cookie } })).status, 401);
  } finally {
    await app.close();
  }
});

test('the Firebase display can read published feeds and sign in without admin API access', async () => {
  const app = await createApplication();
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl() + '/api';
    const origin = 'https://petroleum-union.web.app';
    for (const path of ['/display', '/news/petroleum', '/prices/petroleum']) {
      const response = await fetch(base + path, {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'GET' },
      });
      assert.equal(response.status, 204, path);
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin, path);
      assert.equal(response.headers.get('Access-Control-Allow-Credentials'), null, path);
    }
    const login = await fetch(base + '/auth/login', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(login.status, 400);
    assert.equal(login.headers.get('Access-Control-Allow-Credentials'), 'true');

    const admin = await fetch(base + '/admin/news', {
      method: 'POST',
      headers: { Origin: origin },
    });
    assert.equal(admin.status, 403);
    assert.equal(admin.headers.get('Access-Control-Allow-Origin'), null);

    const session = await fetch(base + '/auth/me', { headers: { Origin: origin } });
    assert.equal(session.status, 401);
    assert.equal(session.headers.get('Access-Control-Allow-Origin'), null);
  } finally {
    await app.close();
  }
});

test('the portal can read the public news feed without admin credentials', async () => {
  const app = await createApplication();
  const news = app.get<NewsRepository>(NEWS_REPOSITORY);
  const publishedAt = new Date('2026-12-01T10:00:00Z');
  const story = {
    id: 42, title: 'A public update', body: 'Details', source: 'Union', imageUrl: null, videoUrl: null, publishedAt,
  };
  news.listWebsiteNews = async (at) => {
    assert.ok(at instanceof Date);
    return [story];
  };
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const origin = 'https://petroleumunion-77237.web.app';
    const response = await fetch(base + '/api/public/news', { headers: { Origin: origin } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
    assert.equal(response.headers.get('access-control-allow-credentials'), null);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), [{ ...story, publishedAt: publishedAt.toISOString() }]);
    const admin = await fetch(base + '/api/admin/news', { headers: { Origin: origin } });
    assert.equal(admin.status, 401);
    assert.equal(admin.headers.get('access-control-allow-origin'), null);
  } finally {
    await app.close();
  }
});
