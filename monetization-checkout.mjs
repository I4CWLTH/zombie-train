import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const cookieName = '__Host-lasttrain_session';
const sessionSeconds = 60 * 60 * 24 * 30;
const paypalBase = 'https://api-m.sandbox.paypal.com';
const database = process.env.DATABASE_URL;
const origin = process.env.APP_ORIGIN;
const clientId = process.env.PAYPAL_SANDBOX_CLIENT_ID;
const secret = process.env.PAYPAL_SANDBOX_CLIENT_SECRET;
const price = process.env.PAYPAL_TEST_PRICE || '1.00';
const checkoutEnabled = Boolean(database && origin && clientId && secret &&
  /^\d{1,6}\.\d{2}$/.test(price) && Number(price) > 0);
const digest = value => createHash('sha256').update(value).digest('hex');
const orderId = /^[A-Z0-9]{8,32}$/;
const accountName = /^[a-z0-9][a-z0-9_-]{2,31}$/;

class CheckoutError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function query(statement, params) {
  const endpoint = new URL(database);
  if (endpoint.protocol !== 'postgresql:' || !endpoint.hostname.endsWith('.neon.tech')) {
    throw new Error('Invalid Neon database configuration');
  }
  const response = await fetch('https://' + endpoint.hostname + '/sql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': database, 'Neon-Raw-Text-Output': 'true' },
    body: JSON.stringify({ query: statement, params }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error('Reader database request failed (' + response.status + ')');
  return (await response.json()).rows;
}

function sessionToken(req) {
  const prefix = cookieName + '=';
  const token = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix))?.slice(prefix.length);
  return /^[0-9a-f]{64}$/.test(token || '') ? token : '';
}

export async function readerAccount(req) {
  const token = sessionToken(req);
  if (!database || !token) return null;
  const [account] = await query(
    'SELECT a.id, a.username, p.capture_id FROM reader_sessions s JOIN reader_accounts a ON a.id=s.account_id LEFT JOIN sandbox_purchases p ON p.account_id=a.id WHERE s.token_hash=$1 AND s.expires_at>now()',
    [digest(token)]);
  return account || null;
}

async function authenticate(req, res, params) {
  const username = (params.get('username') || '').trim().toLowerCase();
  const password = params.get('password') || '';
  if (!accountName.test(username) || password.length < 12 || password.length > 128) {
    throw new CheckoutError(400, 'Use a 3–32 character username and a password of 12–128 characters.');
  }
  let account;
  if (params.get('mode') === 'register') {
    const salt = randomBytes(16).toString('hex');
    const key = await derive(password, salt, 64);
    [account] = await query(
      'INSERT INTO reader_accounts (username,password_hash) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id',
      [username, salt + ':' + key.toString('hex')]);
    if (!account) throw new CheckoutError(409, 'Choose a different username or sign in.');
  } else {
    [account] = await query('SELECT id,password_hash FROM reader_accounts WHERE username=$1', [username]);
    const [salt, hash] = (account?.password_hash || '00000000000000000000000000000000:' + '0'.repeat(128)).split(':');
    const key = await derive(password, salt, 64);
    if (!timingSafeEqual(key, Buffer.from(hash, 'hex')) || !account) {
      throw new CheckoutError(401, 'Check your username and password.');
    }
  }
  const token = randomBytes(32).toString('hex');
  await query('INSERT INTO reader_sessions VALUES ($1,$2,now()+make_interval(secs=>$3::integer))',
    [digest(token), account.id, String(sessionSeconds)]);
  res.setHeader('Set-Cookie', cookieName + '=' + token + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + sessionSeconds);
}

async function sandboxToken() {
  const response = await fetch(paypalBase + '/v1/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(clientId + ':' + secret).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new CheckoutError(502, 'PayPal Sandbox sign-in is unavailable.');
  return (await response.json()).access_token;
}

async function sandboxOrder(token, path, data, requestId) {
  const response = await fetch(paypalBase + '/v2/checkout/orders' + path, {
    method: data ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(data ? { 'Content-Type': 'application/json', Prefer: 'return=representation', 'PayPal-Request-Id': requestId } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  return { ok: response.ok, data: await response.json() };
}

function safeApproval(url) {
  const target = new URL(url);
  if (target.origin !== 'https://www.sandbox.paypal.com' || target.username || target.password) {
    throw new CheckoutError(502, 'PayPal Sandbox returned an invalid approval link.');
  }
  return target.href;
}

async function beginOrder(account) {
  await query('INSERT INTO sandbox_purchases (account_id,amount,currency) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
    [account.id, price, 'USD']);
  const [purchase] = await query('SELECT * FROM sandbox_purchases WHERE account_id=$1', [account.id]);
  if (purchase.capture_id) return '/read';
  if (purchase.approval_url) return safeApproval(purchase.approval_url);
  const token = await sandboxToken();
  const result = await sandboxOrder(token, '', {
    intent: 'CAPTURE',
    purchase_units: [{
      reference_id: purchase.reference,
      description: 'Last Train Chapters 4–15 (Sandbox)',
      amount: { currency_code: purchase.currency, value: purchase.amount },
    }],
    payment_source: { paypal: { experience_context: {
      shipping_preference: 'NO_SHIPPING',
      user_action: 'PAY_NOW',
      return_url: origin + '/checkout/return',
      cancel_url: origin + '/checkout/cancel',
    } } },
  }, purchase.reference);
  const approval = result.data.links?.find(link => ['payer-action', 'approve'].includes(link.rel));
  if (!result.ok || !orderId.test(result.data.id || '') || !approval) {
    throw new CheckoutError(502, 'PayPal Sandbox could not start checkout. Try again.');
  }
  const url = safeApproval(approval.href);
  const [saved] = await query('UPDATE sandbox_purchases SET paypal_order_id=$1,approval_url=$2 WHERE account_id=$3 AND (paypal_order_id IS NULL OR paypal_order_id=$1) RETURNING paypal_order_id',
    [result.data.id, url, account.id]);
  if (!saved) throw new CheckoutError(409, 'Another checkout was started. Try again.');
  return url;
}

export function verifiedCapture(order, purchase) {
  const units = order.purchase_units || [];
  const unit = units[0];
  const captures = unit?.payments?.captures || [];
  const capture = captures[0];
  if (order.id !== purchase.paypal_order_id || order.status !== 'COMPLETED' ||
      units.length !== 1 || unit.reference_id !== purchase.reference || captures.length !== 1 ||
      capture?.status !== 'COMPLETED' || !orderId.test(capture.id || '') ||
      capture.amount?.currency_code !== purchase.currency || capture.amount?.value !== purchase.amount) {
    return null;
  }
  return capture.id;
}

async function captureOrder(account, id) {
  if (!orderId.test(id || '')) throw new CheckoutError(400, 'Invalid order.');
  const [purchase] = await query('SELECT * FROM sandbox_purchases WHERE account_id=$1 AND paypal_order_id=$2', [account.id, id]);
  if (!purchase) throw new CheckoutError(404, 'Order not found for this account.');
  if (purchase.capture_id) return;
  const token = await sandboxToken();
  let result = await sandboxOrder(token, '/' + id + '/capture', {}, 'capture-' + id);
  if (!result.ok || !verifiedCapture(result.data, purchase)) {
    result = await sandboxOrder(token, '/' + id);
  }
  const capture = result.ok && verifiedCapture(result.data, purchase);
  if (!capture) throw new CheckoutError(409, 'PayPal has not confirmed the completed payment. You can retry.');
  const [saved] = await query(
    'UPDATE sandbox_purchases SET capture_id=$1,captured_at=COALESCE(captured_at,now()) WHERE account_id=$2 AND paypal_order_id=$3 AND (capture_id IS NULL OR capture_id=$1) RETURNING capture_id',
    [capture, account.id, id]);
  if (!saved) throw new CheckoutError(409, 'The payment could not be matched to this account.');
}

async function form(req) {
  if (!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')) {
    throw new CheckoutError(415, 'Use the checkout form.');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 4096) throw new CheckoutError(413, 'The submitted form is too large.');
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

const attempts = new Map();
function limitSignIn(req) {
  const minute = Math.floor(Date.now() / 60000);
  const ip = req.headers['x-forwarded-for']?.split(',').at(-1)?.trim() || req.socket.remoteAddress;
  if (attempts.get('minute') !== minute) {
    attempts.clear();
    attempts.set('minute', minute);
  }
  const count = attempts.get(ip) || 0;
  if (count >= 12 || attempts.size > 4096) throw new CheckoutError(429, 'Please wait a minute and try again.');
  attempts.set(ip, count + 1);
}

const page = (title, main) => '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + ' — Last Train</title><style>body{margin:3rem auto;padding:0 1rem;max-width:34rem;background:#111414;color:#fff6e2;font:1rem/1.6 system-ui}a{color:#f5cf86}label,input{display:block}input,button{padding:.55rem;margin:.3rem 0 .7rem}</style><main><h1>' + title + '</h1>' + main + '<p><a href="/read">Back to the story</a></p></main></html>';
const html = 'text/html; charset=utf-8';

export async function handleCheckout(req, res, url, reply) {
  if (!['/account', '/account/logout', '/checkout', '/checkout/start', '/checkout/return', '/checkout/cancel'].includes(url.pathname)) return false;
  const send = (status, title, content) => reply(req, res, status, page(title, content), html);
  const redirect = location => { res.writeHead(303, { Location: location, 'Cache-Control': 'private, no-store' }); res.end(); };
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST') throw new CheckoutError(405, 'Method not allowed.');
    if (req.method === 'POST' && (!origin || req.headers.origin !== origin)) throw new CheckoutError(403, 'Open checkout from the story site.');
    const account = await readerAccount(req);
    if (url.pathname === '/account') {
      if (req.method === 'POST') {
        if (!database) throw new CheckoutError(503, 'Reader accounts are being configured.');
        limitSignIn(req);
        await authenticate(req, res, await form(req));
        redirect('/checkout');
      } else if (account) {
        send(200, 'Your reader account', '<p>Signed in as ' + account.username + '.</p><form method="post" action="/account/logout"><button>Sign out</button></form><p><a href="/checkout">Continue to checkout</a></p>');
      } else {
        send(200, 'Reader account', '<form method="post"><label>Username<input name="username" autocomplete="username" minlength="3" maxlength="32" required></label><label>Password<input type="password" name="password" required minlength="12" maxlength="128"></label><button name="mode" value="login">Sign in</button> <button name="mode" value="register">Create sandbox account</button></form>');
      }
    } else if (url.pathname === '/account/logout' && req.method === 'POST') {
      if (database && sessionToken(req)) await query('DELETE FROM reader_sessions WHERE token_hash=$1', [digest(sessionToken(req))]);
      res.setHeader('Set-Cookie', cookieName + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
      redirect('/read');
    } else if (!account) {
      redirect('/account');
    } else if (url.pathname === '/checkout/cancel' && req.method !== 'POST') {
      send(200, 'Checkout canceled', '<p>Your access has not changed. <a href="/checkout">Retry checkout</a>.</p>');
    } else if (account.capture_id) {
      redirect('/read');
    } else if (!checkoutEnabled) {
      send(503, 'Sandbox checkout', '<p>PayPal Sandbox credentials are being configured.</p>');
    } else if (url.pathname === '/checkout/start' && req.method === 'POST') {
      redirect(await beginOrder(account));
    } else if (url.pathname === '/checkout/return' && req.method === 'POST') {
      await captureOrder(account, (await form(req)).get('token'));
      redirect('/read');
    } else if (url.pathname === '/checkout/return') {
      const id = url.searchParams.get('token');
      if (!orderId.test(id || '')) throw new CheckoutError(400, 'Invalid order.');
      send(200, 'Confirm sandbox payment', '<form method="post"><input type="hidden" name="token" value="' + id + '"><button>Complete purchase</button></form>');
    } else if (url.pathname === '/checkout' && req.method !== 'POST') {
      send(200, 'Unlock Chapters 4–15', '<p>One USD $' + price + ' test payment. PayPal Sandbox uses test funds.</p><form method="post" action="/checkout/start"><button>Continue to PayPal Sandbox</button></form>');
    } else {
      throw new CheckoutError(405, 'Method not allowed.');
    }
  } catch (error) {
    if (!(error instanceof CheckoutError)) {
      console.error('Checkout request failed:', error.name);
      send(502, 'Try again', '<p>Checkout is temporarily unavailable.</p>');
    } else {
      send(error.status, 'Checkout', '<p>' + error.message + '</p><p><a href="/checkout">Open checkout</a></p>');
    }
  }
  return true;
}
