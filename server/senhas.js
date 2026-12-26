'use strict';
const crypto = require('node:crypto'), { promisify } = require('node:util'), scrypt = promisify(crypto.scrypt);
const N = 16384, r = 8, p = 1;
async function cifra(s) { const sal = crypto.randomBytes(16), h = await scrypt(String(s).normalize('NFC'), sal, 32, { N, r, p }); return ['scrypt', N, r, p, sal.toString('base64'), h.toString('base64')].join('$'); }
async function confere(s, g) { const [, n, a, b, sal, h] = g.split('$'), x = Buffer.from(h, 'base64'), y = await scrypt(String(s).normalize('NFC'), Buffer.from(sal, 'base64'), x.length, { N: +n, r: +a, p: +b }); return crypto.timingSafeEqual(x, y); }
module.exports = { cifra, confere, resumo: t => crypto.createHash('sha256').update(t).digest('hex') };
