// Genera el par de claves VAPID para las notificaciones push. Uso: node generar-vapid.mjs
import { generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pub = publicKey.export({ format: 'jwk' });
const priv = privateKey.export({ format: 'jwk' });
const b64 = (s) => Buffer.from(s, 'base64url');
const publica = Buffer.concat([Buffer.from([4]), b64(pub.x), b64(pub.y)]).toString('base64url');

console.log('VAPID_PUBLIC_KEY  =', publica);
console.log('VAPID_PRIVATE_KEY =', priv.d);
console.log('\nLa pública va en config.js y en los secrets de Supabase; la privada SOLO en los secrets.');
