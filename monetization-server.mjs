import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { runInNewContext } from 'node:vm';
import { handleCheckout, readerAccount } from './monetization-checkout.mjs';

const FREE_CHAPTERS = 3;
const root = new URL('./', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const storyScript = read('assets/data/story.js');
const originalReader = read('index.html');
const memories = read('assets/js/memories.js');
const finaleScript = /<script>(window\.ZOMBIE_TRAIN_STORY\.push\(\.\.\.\[[\s\S]+?\]\);)<\/script>/g;

function replaceOnce(source, pattern, replacement) {
  const output = source.replace(pattern, replacement);
  if (source === output) throw new Error('Expected reader source marker is missing: ' + pattern);
  return output;
}

const finale = [...originalReader.matchAll(finaleScript)];
if (finale.length !== 1) throw new Error('Expected exactly one expanded finale payload');
const context = { window: {} };
runInNewContext(storyScript + '\n' + finale[0][1], context, { timeout: 1000 });
const story = context.window.ZOMBIE_TRAIN_STORY;
if (story.length !== 15 || story.some(chapter => typeof chapter.text !== 'string' || !chapter.text)) {
  throw new Error('Expected 15 complete story chapters');
}
const freeStory = story.map((chapter, index) => index < FREE_CHAPTERS
  ? chapter
  : { title: 'Chapter ' + (index + 1), mood: 'memory', text: '', locked: true });
const jsonForScript = value => JSON.stringify(value).replaceAll('<', '\\u003c');

function manifest(path, global) {
  const context = { window: {} };
  runInNewContext(read(path), context, { timeout: 1000 });
  const full = context.window[global];
  const free = Object.fromEntries(Object.entries(full).filter(([number]) => Number(number) <= FREE_CHAPTERS));
  return [full, free].map(value => 'window.' + global + '=' + jsonForScript(value) + ';');
}

const art = manifest('assets/data/memory-art.js', 'LT_MEMORY_ART');
const timings = manifest('assets/data/memory-times.js', 'LT_MEMORY_TIMES');
const lockedMemories = replaceOnce(memories, /const beats=(\[\[.+\]\]);/, (_, raw) =>
  'const beats=' + jsonForScript(JSON.parse(raw).slice(0, FREE_CHAPTERS)) + ';');
const freeAudio = replaceOnce(read('assets/js/audio.js'), 'window.ZOMBIE_TRAIN_STORY || []',
  '(window.ZOMBIE_TRAIN_STORY || []).filter(chapter => !chapter.locked)');

const reader = replaceOnce(originalReader, finale[0][0], '');
const freeReader = replaceOnce(
  replaceOnce(reader, /const shots=\[\r?\n([\s\S]+?)\r?\n\];/, (_, contents) =>
    'const shots=[\n' + contents.split(/\r?\n/).slice(0, FREE_CHAPTERS).join('\n') + '\n];'),
  /radio:'Emergency channel seven[^']*'/, "radio:'Emergency channel seven • Static.'");
const lockedReader = replaceOnce(freeReader, 'function showChapter(n){', [
  'function showChapter(n){',
  "if(story[n]?.locked){stopDrama();stopVoice();document.getElementById('purchasePrompt').showModal();return;}",
].join(''));
const publicReader = replaceOnce(
  replaceOnce(lockedReader, 'const bookmarkKey=', 'if(story[current]?.locked)current=0;\nconst bookmarkKey='),
  '</body>',
  '<dialog id="purchasePrompt" aria-labelledby="purchaseTitle"><h2 id="purchaseTitle">Unlock Chapters 4–15</h2><p>One purchase unlocks the remaining chapters and their narration.</p><p><a href="/checkout">Continue to PayPal Sandbox</a></p><form method="dialog"><button>Keep reading the free chapters</button></form></dialog></body>');
const landing = replaceOnce(
  replaceOnce(read('landing.html'), 'assets/images/memories/ch15/scene-07.webp', 'assets/images/memories/ch02/scene-01.webp'),
  'href="index.html"', 'href="/read"');

const types = {
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4',
};
const publicFiles = new Set([
  '/assets/css/style.css', '/assets/js/app.js', '/assets/js/ambient.js',
  '/assets/data/radio-scenes.js',
]);
const sharedImage = /^\/assets\/images\/(?:backgrounds|character|exterior|interiors|zombies)\/[a-z0-9_.-]+\.(?:png|webp|jpe?g|svg)$/i;
const sharedAudio = /^\/assets\/audio\/(?:ambient-loop\.m4a|radio-scenes\/scene-(?:0[1-9]|1[0-9]|20)\.mp3|local\/(?:train|wind|rain|distant-moan|radio-static)\.js)$/;
const narration = /^\/assets\/narration\/chapter-(0[1-9]|1[0-5])\.mp3$/;
const illustration = /^\/assets\/images\/memories\/ch(0[1-9]|1[0-5])\/[a-z0-9_.-]+$/i;
const privateCache = 'private, no-store';

function reply(req, res, status, content, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': privateCache });
  res.end(req.method === 'HEAD' ? undefined : content);
}

function stream(req, res, path, cache) {
  const file = new URL('.' + path, root);
  const type = types[extname(path)];
  if (!type) return reply(req, res, 404, 'File not found');
  let size;
  try {
    const stats = statSync(file);
    if (!stats.isFile()) return reply(req, res, 404, 'File not found');
    size = stats.size;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return reply(req, res, 404, 'File not found');
    throw error;
  }
  const headers = { 'Content-Type': type, 'Cache-Control': cache, 'Accept-Ranges': 'bytes' };
  let start = 0;
  let end = size - 1;
  if (req.headers.range) {
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (range && (range[1] || range[2])) {
      start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      end = range[1] && range[2] ? Math.min(end, Number(range[2])) : end;
    } else {
      start = size;
    }
    if (start >= size || start > end) {
      res.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + size });
      return res.end();
    }
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
  }
  headers['Content-Length'] = end - start + 1;
  res.writeHead(req.headers.range ? 206 : 200, headers);
  if (req.method === 'HEAD' || size === 0) return res.end();
  const input = createReadStream(file, { start, end });
  input.on('error', error => res.destroy(error));
  res.on('close', () => input.destroy());
  input.pipe(res);
}

async function serve(req, res) {
  // An allowlist keeps repository sources, raw manuscripts, and build files private.
  const url = new URL(req.url, 'http://localhost');
  const { pathname: path } = url;
  const html = 'text/html; charset=utf-8';
  const js = 'text/javascript; charset=utf-8';
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (await handleCheckout(req, res, url, reply)) return;
  if (req.method !== 'GET' && req.method !== 'HEAD') return reply(req, res, 405, 'Method not allowed');
  if (path === '/healthz') return reply(req, res, 200, 'ok');
  if (path === '/' || path === '/landing.html') return reply(req, res, 200, landing, html);
  const chapterAsset = narration.exec(path) || illustration.exec(path);
  const isPaidAsset = chapterAsset && Number(chapterAsset[1]) > FREE_CHAPTERS;
  const accountAwareRoute = ['/read', '/index.html', '/assets/data/story.js', '/assets/data/memory-art.js',
    '/assets/data/memory-times.js', '/assets/js/memories.js', '/assets/js/audio.js'].includes(path);
  const paid = (isPaidAsset || accountAwareRoute) && Boolean((await readerAccount(req))?.capture_id);
  const manifestIndex = paid ? 0 : 1;

  if (path === '/read' || path === '/index.html') return reply(req, res, 200, paid ? reader : publicReader, html);
  if (path === '/assets/data/story.js') return reply(req, res, 200, 'window.ZOMBIE_TRAIN_STORY=' + jsonForScript(paid ? story : freeStory) + ';', js);
  if (path === '/assets/data/memory-art.js') return reply(req, res, 200, art[manifestIndex], js);
  if (path === '/assets/data/memory-times.js') return reply(req, res, 200, timings[manifestIndex], js);
  if (path === '/assets/js/memories.js') return reply(req, res, 200, paid ? memories : lockedMemories, js);
  if (path === '/assets/js/audio.js') return reply(req, res, 200, paid ? read('assets/js/audio.js') : freeAudio, js);
  if (chapterAsset) {
    if (isPaidAsset && !paid) return reply(req, res, 403, 'Chapter locked');
    return stream(req, res, path, isPaidAsset ? privateCache : 'public, max-age=300');
  }
  if (publicFiles.has(path) || sharedImage.test(path) || sharedAudio.test(path)) return stream(req, res, path, 'public, max-age=300');
  return reply(req, res, 404, 'File not found');
}

createServer(async (req, res) => {
  try {
    await serve(req, res);
  } catch (error) {
    console.error(error);
    if (res.headersSent) return res.destroy(error);
    reply(req, res, 500, 'Unexpected server error');
  }
}).listen(Number(process.env.PORT || 3000), '0.0.0.0');
