import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { connect } from './db.mjs';
import { register, authenticate, account, logout } from './auth.mjs';
import { generate, listKeys, recover } from './keys.mjs';
import { page } from './page.mjs';

const css = readFileSync(new URL('demo.css', import.meta.url));
const messages = { registered:'Account created. Sign in to continue.', signedIn:'Signed in.', signedOut:'Signed out.', generated:'Private key generated. All three shares were stored.', recovered:'Recovery verified: the reconstructed key matches its original digest.' };
const fail = (status, message) => Object.assign(new Error(message), { status });
const cookie = 'ct_demo_session';
async function form(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') throw fail(415,'Unsupported form format.');
  let size = 0; const chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > 8192) throw fail(413,'Form too large.'); chunks.push(chunk); }
  return new URLSearchParams(Buffer.concat(chunks).toString());
}
export function demoServer([main,...shards]) {
  let windowEnd = 0, attempts = 0;
  return createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store'); res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    const token = (req.headers.cookie || '').match(/(?:^|;\s*)ct_demo_session=([^;]*)/)?.[1];
    let user = null;
    try {
      const host = `127.0.0.1:${req.socket.localPort}`;
      if (req.headers.host !== host) throw fail(403,'Use the loopback address printed by the demo.');
      const dest = new URL(req.url,`http://${host}`);
      if (req.method === 'GET' && dest.pathname === '/demo.css') { res.writeHead(200,{'Content-Type':'text/css'}); return res.end(css); }
      if (req.method === 'GET' && dest.pathname === '/') {
        user = token ? await account(main,token) : null;
        const keys = user ? await listKeys(main,user.id) : [];
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
        return res.end(page(user,keys));
      }
      if (req.method !== 'POST') throw fail(404,'Page not found.');
      if (req.headers.origin !== `http://${host}`) throw fail(403,'Cross-origin request rejected.');
      const data = await form(req); let result;
      if (dest.pathname === '/register' || dest.pathname === '/login') {
        if (Date.now() >= windowEnd) { windowEnd = Date.now() + 60000; attempts = 0; }
        if (++attempts > 30) throw fail(429,'Too many attempts. Try again in one minute.');
        const email = data.get('email'), password = data.get('password');
        if (dest.pathname === '/register') { await register(main,email,password); result = 'registered'; }
        else { const session = await authenticate(main,()=>shards,'login',{email,password},token); res.setHeader('Set-Cookie',`${cookie}=${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600`); user = await account(main,session); result = 'signedIn'; }
      } else {
        user = token ? await account(main,token) : null;
        if (!user) throw fail(401,'Sign in to continue.');
        if (dest.pathname === '/logout') { await logout(main,token); res.setHeader('Set-Cookie',`${cookie}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`); user = null; result = 'signedOut'; }
        else if (dest.pathname === '/generate') { await generate(main,shards,user.id); result = 'generated'; }
        else if (dest.pathname === '/recover') {
          const available = new Set(data.getAll('share'));
          await recover(main,shards.filter((_,i)=>available.has('ABC'[i])),user.id,data.get('keyId'));
          result = 'recovered';
        } else throw fail(404,'Page not found.');
      }
      const keys = user ? await listKeys(main,user.id) : [];
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}); res.end(page(user,keys,messages[result]));
    } catch (err) {
      const controlled = Number.isInteger(err.status) && err.status >= 400 && err.status <= 599;
      const keys = user ? await listKeys(main,user.id).catch(()=>[]) : [];
      res.writeHead(controlled ? err.status : 503,{'Content-Type':'text/html; charset=utf-8'});
      res.end(page(user,keys,controlled ? err.message : 'Service unavailable. Check the database connections and migration.',true));
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = demoServer(connect());
  server.listen(4317,'127.0.0.1',()=>console.log('Security Demo: http://127.0.0.1:4317/'));
}
