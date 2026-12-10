import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { createLab, LabError, profiles } from './lab.mjs';

const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
]);

function json(response, status, payload) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(payload));
}

async function readAction(request) {
  if (Number(request.headers['content-length']) > 1024) throw new LabError('The request is too large.');
  const pieces = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > 1024) throw new LabError('The request is too large.');
    pieces.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(pieces).toString('utf8'));
  } catch {
    throw new LabError('Enter a valid action.');
  }
}

export async function start(profile, port = profile.webPort) {
  const lab = await createLab(profile);
  const actionToken = randomBytes(24).toString('hex');
  const server = createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; form-action 'self'");
    const httpPort = server.address().port;
    const allowedHosts = [`127.0.0.1:${httpPort}`, `localhost:${httpPort}`];
    if (!allowedHosts.includes(request.headers.host)) return json(response, 403, { error: 'Use the loopback URL or the SSH tunnel.' });
    try {
      if (request.method === 'GET' && staticFiles.has(request.url)) {
        const [name, mime] = staticFiles.get(request.url);
        response.writeHead(200, { 'Content-Type': mime });
        return response.end(await readFile(new URL(`../web/${name}`, import.meta.url)));
      }
      if (request.method === 'GET' && request.url === '/api/state') {
        return json(response, 200, { ...await lab.snapshot(), actionToken });
      }
      if (request.method === 'GET' && request.url === '/api/evidence') {
        return json(response, 200, await lab.evidence());
      }
      if (request.method === 'POST' && request.url === '/api/action') {
        if (request.headers.origin !== `http://${request.headers.host}` ||
            request.headers['x-lab-token'] !== actionToken ||
            request.headers['content-type'] !== 'application/json') {
          return json(response, 403, { error: 'Restart this action from the current lab page.' });
        }
        return json(response, 200, await lab.action(await readAction(request)));
      }
      return json(response, 404, { error: 'This lab page does not exist.' });
    } catch (error) {
      if (error instanceof LabError) return json(response, 400, { error: error.message });
      console.error('Lab request failed:', error.shortMessage || error.message);
      return json(response, 500, { error: 'The chain operation could not complete. Refresh to check its current state.' });
    }
  });

  try {
    await once(server.listen(port, '127.0.0.1'), 'listening');
  } catch (error) {
    await lab.close();
    throw error;
  }
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    async close() {
      const closed = once(server, 'close');
      server.close();
      await closed;
      await lab.close();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const profile = Object.hasOwn(profiles, process.argv[2]) ? profiles[process.argv[2]] : null;
  if (!profile) {
    console.error('Usage: npm start -- aws | google');
    process.exitCode = 1;
  } else {
    const lab = await start(profile);
    console.log(`${profile.name} profile · private test chain ${profile.chainId}\nOpen ${lab.url}`);
    const stop = async () => { await lab.close(); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  }
}
