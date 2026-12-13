// Private BN254 sidecar for the deployed wallet contracts. No signing credentials.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { groth16 } from 'snarkjs';

const hashes = {
  account_creation: [
    '79c235607be2ad8eb001a7e5f22f64b9634b19d722e512962c7676482bf29c76',
    '53e371c5807d8b488636565cbe13cb3efffe8e26d440c2ddd9cc2e418dcfbddf',
  ],
  email_sender: [
    'eb69a3b57290caaeb365451fdc0609d1a65c5eb6ea4b3f68d0153ebbe48ae2b8',
    'de731015914be1909b134905ae2704523ed6d26cefcdf54ede273724bf702e12',
  ],
  claim: [
    '931ba1f4cc59f04cbee8742e2081fa7cf0cee87c25e7beb94b38a222a6ff0256',
    '4f980c3efeb7697e54ba5cc35a5b1288e457c028c878b95fe4d9878304a7d9a2',
  ],
};

export async function parameters(root) {
  const routes = new Map();
  for (const [name, expected] of Object.entries(hashes)) {
    const files = ['wasm', 'zkey'].map(ext => join(root, name + '.' + ext));
    for (const [i, path] of files.entries()) {
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(path)) hash.update(chunk);
      if (hash.digest('hex') !== expected[i]) throw new Error('Unexpected parameters for ' + name);
    }
    routes.set('/prove/' + name, files);
  }
  return routes;
}

export function server(routes, prove = groth16.fullProve) {
  let busy = false;
  return createServer(async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    if (req.url === '/health' && req.method === 'GET') return send(200, { ready: true });
    if (!routes.has(req.url) || req.method !== 'POST') return send(404, {});
    if (busy) return send(503, {});
    busy = true;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1024 * 1024) return send(413, {});
        chunks.push(chunk);
      }
      // The Rust relayer JSON-encodes its witness input inside the request.
      const { input } = JSON.parse(Buffer.concat(chunks).toString());
      if (typeof input !== 'string') return send(400, {});
      const witness = JSON.parse(input);
      if (!witness || typeof witness !== 'object' || Array.isArray(witness)) return send(400, {});
      const { proof, publicSignals } = await prove(witness, ...routes.get(req.url),
        undefined, undefined, { singleThread: true });
      return send(200, { proof, pub_signals: publicSignals });
    } catch {
      // A witness error can contain private inputs. Never echo or log it.
      return send(422, {});
    } finally {
      busy = false;
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const routes = await parameters(process.env.PARAMS_DIR || '/params');
  server(routes).listen(8081, '127.0.0.1', () => console.log('Wallet prover ready'));
}
