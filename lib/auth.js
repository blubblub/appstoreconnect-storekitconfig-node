import fs from 'fs/promises';
import jwt from 'jsonwebtoken';

// Generates a signed JWT for App Store Connect API
// Required: issuerId (from App Store Connect), keyId (parsed from key file name or provided), privateKeyPath (path to .p8)
export async function generateToken({ issuerId, privateKeyPath, keyId }) {
  if (!issuerId) throw new Error('Missing issuerId');
  if (!privateKeyPath) throw new Error('Missing privateKeyPath');

  // Attempt to infer keyId from filename like AuthKey_ABCDEF1234.p8 if not explicitly provided
  let inferredKeyId = keyId;
  if (!inferredKeyId) {
    const match = privateKeyPath.match(/AuthKey_([A-Za-z0-9]+)\.p8$/);
    if (match) inferredKeyId = match[1];
  }
  if (!inferredKeyId) {
    throw new Error('Missing keyId. Provide via APPSTORE_KEY_ID or use a key file named like AuthKey_<KEYID>.p8');
  }

  const privateKey = await fs.readFile(privateKeyPath, 'utf8');

  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: issuerId,
    exp: now + 20 * 60, // 20 minutes
    aud: 'appstoreconnect-v1'
  };

  const token = jwt.sign(payload, privateKey, {
    algorithm: 'ES256',
    header: {
      alg: 'ES256',
      kid: inferredKeyId,
      typ: 'JWT'
    }
  });

  return token;
}

