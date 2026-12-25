import { createECDH, hkdfSync } from 'node:crypto';

export interface Keys {
  publicKey: string;
  privateKey: string;
}

/**
 * The key pair that tells a browser's push service an alert is really from us. It is worked out
 * from the server's own secret, so there is nothing more to set up, store or lose.
 */
export function pushKeys(secret: string): Keys {
  const privateKey = Buffer.from(hkdfSync('sha256', secret, '', 'krikbuzz web push', 32));
  const pair = createECDH('prime256v1');
  pair.setPrivateKey(privateKey);
  return {
    publicKey: pair.getPublicKey('base64url'),
    privateKey: privateKey.toString('base64url'),
  };
}
