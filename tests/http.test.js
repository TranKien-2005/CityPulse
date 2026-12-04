import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import express from 'express';
import sharp from 'sharp';
import { createApi } from '../server/http.js';
import { openStore } from '../server/store.js';

const staff = { username: 'reviewer', password: 'reviewer-demo-password' };
const draft = { title: 'Ngập nước đoạn gần ngã tư', description: 'Mưa lớn gây ngập nước, xe máy qua đường bị tắt máy.', address: 'Đường Lê Thánh Tôn', category: 'flood', lat: 10.78, lng: 106.7 };

function form(values, photo) {
  const body = new FormData();
  for (const [key, value] of Object.entries(values)) body.append(key, value);
  if (photo) body.append('photo', new Blob([photo], { type: 'image/png' }), 'street.png');
  return body;
}

test('API connects reporting, duplicate review, live status and persistent history', { timeout: 15_000 }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'citypulse-test-'));
  const path = join(directory, 'citypulse.sqlite');
  const store = openStore(path);
  const app = express();
  app.use('/api', createApi(store, { staff }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const channelAbort = new AbortController();
  t.after(async () => {
    channelAbort.abort();
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    await closed;
    store.close();
    for (const suffix of ['', '-wal', '-shm']) await rm(`${path}${suffix}`, { force: true });
    await rmdir(directory);
  });

  const events = await fetch(`${base}/events`, { signal: channelAbort.signal });
  const reader = events.body.getReader();
  const decoder = new TextDecoder();
  assert.match(decoder.decode((await reader.read()).value), /event: ready/);

  const photo = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#445566' } }).png().toBuffer();
  const invalid = await fetch(`${base}/reports`, { method: 'POST', body: form({ ...draft, lng: '' }) });
  assert.equal(invalid.status, 422);
  const invalidPhoto = await fetch(`${base}/reports`, { method: 'POST', body: form(draft, Buffer.from('invalid')) });
  assert.equal(invalidPhoto.status, 422);
  const created = await fetch(`${base}/reports`, { method: 'POST', body: form(draft, photo) });
  assert.equal(created.status, 201);
  const { report } = await created.json();
  assert.equal(report.hasPhoto, true);
  assert.equal(report.activity.length, 1);
  assert.match(decoder.decode((await reader.read()).value), /event: reports/);
  const photoResponse = await fetch(`${base}/reports/${report.id}/photo`);
  assert.equal(photoResponse.headers.get('content-type'), 'image/webp');
  assert.equal((await sharp(Buffer.from(await photoResponse.arrayBuffer())).metadata()).format, 'webp');

  const match = await fetch(`${base}/reports`, { method: 'POST', body: form(draft) });
  assert.equal(match.status, 409);
  assert.equal((await match.json()).duplicates[0].id, report.id);
  const confirmed = await fetch(`${base}/reports`, { method: 'POST', body: form({ ...draft, confirmDuplicate: true }) });
  assert.equal(confirmed.status, 201);
  assert.match(decoder.decode((await reader.read()).value), /event: reports/);

  const statusUrl = `${base}/reports/${report.id}/status`;
  const change = { status: 'in_progress', note: 'Đội phụ trách kiểm tra điểm ngập.', version: 1 };
  const json = { 'Content-Type': 'application/json' };
  const patch = (body, cookies = {}) => fetch(statusUrl, { method: 'PATCH', headers: { ...json, ...cookies }, body: JSON.stringify(body) });
  assert.equal((await patch(change)).status, 401);
  assert.equal((await patch(change, { Origin: 'https://example.net' })).status, 403);
  const login = await fetch(`${base}/session`, { method: 'POST', headers: json, body: JSON.stringify(staff) });
  assert.equal(login.status, 200);
  const session = login.headers.get('set-cookie');
  assert.match(session, /HttpOnly/);
  const cookie = { Cookie: session.split(';', 1)[0] };
  assert.equal((await patch({ ...change, status: 'resolved' }, cookie)).status, 422);
  const updated = await patch(change, cookie);
  assert.equal(updated.status, 200);
  assert.match(decoder.decode((await reader.read()).value), /event: reports/);
  assert.equal((await patch(change, cookie)).status, 409);
  const finished = await patch({ ...change, status: 'resolved', version: 2, note: 'Đã thông cống và xác nhận nước rút.' }, cookie);
  assert.equal(finished.status, 200);
  assert.match(decoder.decode((await reader.read()).value), /event: reports/);

  const confirmUrl = (id) => `${base}/reports/${id}/confirm`;
  const open = (await confirmed.json()).report;
  const first = await fetch(confirmUrl(open.id), { method: 'POST' });
  assert.equal(first.status, 200);
  const voter = first.headers.get('set-cookie');
  assert.match(voter, /citypulse_voter=[a-f0-9]{48}; .*HttpOnly/);
  const voterCookie = { Cookie: voter.split(';', 1)[0] };
  const firstBody = await first.json();
  assert.equal(firstBody.added, true);
  assert.equal(firstBody.report.confirmations, 1);
  assert.equal(firstBody.report.confirmedByMe, true);
  assert.match(decoder.decode((await reader.read()).value), /event: reports/);
  const repeat = await (await fetch(confirmUrl(open.id), { method: 'POST', headers: voterCookie })).json();
  assert.equal(repeat.added, false);
  assert.equal(repeat.report.confirmations, 1);
  assert.equal((await (await fetch(`${base}/reports/${open.id}`, { headers: voterCookie })).json()).report.confirmedByMe, true);
  assert.equal((await (await fetch(`${base}/reports/${open.id}`)).json()).report.confirmedByMe, false);
  assert.equal((await fetch(confirmUrl(open.id), { method: 'POST' })).status, 200);
  assert.equal((await (await fetch(`${base}/reports/${open.id}`)).json()).report.confirmations, 2);
  assert.match(decoder.decode((await reader.read()).value), /event: reports/);
  assert.equal((await fetch(confirmUrl(report.id), { method: 'POST' })).status, 422);
  assert.equal((await fetch(confirmUrl('CP-NOPE'), { method: 'POST' })).status, 404);
  assert.equal((await fetch(confirmUrl(open.id), { method: 'POST', headers: { Origin: 'https://example.net' } })).status, 403);
  assert.equal((await (await fetch(`${base}/reports`)).json()).reports.find(({ id }) => id === open.id).confirmations, 2);

  const snapshot = openStore(path);
  try {
    assert.equal(snapshot.list().length, 2);
    assert.deepEqual(snapshot.get(report.id).activity.map(({ status }) => status), ['submitted', 'in_progress', 'resolved']);
  } finally { snapshot.close(); }
  assert.equal((await fetch(`${base}/session`, { method: 'DELETE', headers: cookie })).status, 204);
  assert.equal((await patch({ ...change, version: 3 }, cookie)).status, 401);
  await reader.cancel();
});
