import { createServer } from 'node:http';

const login = `<h1>Sign in</h1><form method="post" action="/login">
  <label>Email<input name="email" type="email" required></label>
  <label>Password<input name="password" type="password" required></label>
  <button>Sign in</button></form>`;

function store(query: string) {
  const products = ['Studio headphones', 'Wireless keyboard', 'USB microphone'];
  const matches = products.filter((name) => name.toLowerCase().includes(query.toLowerCase()));
  return `<h1>Products</h1><form action="/products">
    <label>Search products<input type="search" name="q"></label><button>Search</button>
    </form><ul>${matches.map((name) => `<li>${name}</li>`).join('')}</ul>
    <a href="/checkout">Checkout</a>`;
}

// A deliberately deterministic test fixture, not a real authentication service.
createServer(async (req, res) => {
  const url = new URL('http://127.0.0.1:4179' + req.url);
  function page(body: string, status = 200) {
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="en"><title>Studio Supply</title>
      <style>body{font:17px system-ui;background:#eef2f7;color:#142034}
      main{background:white;margin:8vh auto;max-width:430px;padding:40px;border-radius:18px}
      input,button{display:block;margin:10px 0 20px;padding:12px;border-radius:8px;
      font:inherit;border:1px solid #a5afbc}button{background:#334bdb;color:white}
      li{padding:10px} [role=alert]{color:#b91332}</style>
      <main><strong>Studio Supply</strong>${body}</main></html>`);
  }
  if (url.pathname === '/') return page(login);
  if (url.pathname === '/login' && req.method === 'POST') {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 2048) return page('Form too large', 413);
    }
    const form = new URLSearchParams(body);
    if (form.get('email') !== 'qa@example.test' || form.get('password') !== 'demo-only') {
      return page(`${login}<p role="alert">Invalid email or password</p>`, 401);
    }
    res.writeHead(303, { location: '/products' });
    return res.end();
  }
  if (url.pathname === '/products') return page(store(url.searchParams.get('q') ?? ''));
  if (url.pathname === '/checkout') {
    return page(`<h1>Checkout</h1><p>Studio headphones · $89</p>
      <form method="post" action="/api/orders"><button>Place order</button></form>`);
  }
  if (url.pathname === '/api/orders' && req.method === 'POST') {
    res.writeHead(503, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Order service unavailable' }));
  }
  page('Not found', 404);
}).listen(4179, '127.0.0.1');
