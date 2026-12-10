import http from 'node:http';
import { PassThrough } from 'node:stream';

/**
 * Dispatch an HTTP request directly through an Express app instance without binding a TCP port.
 */
export async function injectRequest(
  app,
  { method = 'GET', path = '/', headers = {}, body, rawBody } = {}
) {
  const socket = new PassThrough();
  socket.remoteAddress = '127.0.0.1';
  socket.encrypted = false;

  const req = new http.IncomingMessage(socket);
  req.method = method.toUpperCase();
  req.url = path;

  const normalizedHeaders = {};
  for (const [k, v] of Object.entries(headers)) {
    normalizedHeaders[k.toLowerCase()] = v;
  }

  let payloadBuffer = null;
  if (rawBody !== undefined) {
    payloadBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  } else if (body !== undefined) {
    payloadBuffer = Buffer.from(JSON.stringify(body), 'utf8');
  }

  if (payloadBuffer !== null) {
    if (!normalizedHeaders['content-type']) {
      normalizedHeaders['content-type'] = 'application/json';
    }
    normalizedHeaders['content-length'] = String(payloadBuffer.length);
  }

  req.headers = normalizedHeaders;

  const res = new http.ServerResponse(req);
  const chunks = [];
  const originalWrite = res.write.bind(res);
  const originalEnd = res.end.bind(res);

  res.write = (chunk, encoding, cb) => {
    if (chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
    }
    return originalWrite(chunk, encoding, cb);
  };

  const done = new Promise((resolve, reject) => {
    res.on('error', reject);
    res.end = (chunk, encoding, cb) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      }
      const result = originalEnd(chunk, encoding, cb);
      const text = Buffer.concat(chunks).toString('utf8');
      let json = null;
      if (text) {
        try {
          json = JSON.parse(text);
        } catch {
          json = null;
        }
      }
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        text,
        json
      });
      return result;
    };
  });

  app(req, res);

  if (payloadBuffer !== null) {
    req.push(payloadBuffer);
  }
  req.push(null);

  return done;
}
