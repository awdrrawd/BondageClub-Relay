import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('root loader.user.js matches the template filled with the official origin', async () => {
  const origin = 'https://bondageclub-relay.pages.dev';
  const expected = (await read('src/client.user.js'))
    .replace('"__RELAY_ORIGIN__"', JSON.stringify(origin))
    .replaceAll('__INSTALL_URL__', `${origin}/install.user.js`);
  assert.equal((await read('loader.user.js')).replaceAll('\r\n', '\n'), expected.replaceAll('\r\n', '\n'), 'run npm run build');
});
