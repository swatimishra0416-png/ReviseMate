const http = require('node:http');
const app = require('../../server');

async function startTestServer() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function request(method, path, body, rawBody = null) {
    const options = {
      method,
      headers: {}
    };

    if (rawBody !== null) {
      options.headers['Content-Type'] = 'application/json';
      options.body = rawBody;
    } else if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }

    const res = await fetch(`${baseUrl}${path}`, options);
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }

    return { status: res.status, data };
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
  }

  return { request, close, baseUrl };
}

module.exports = { startTestServer };
