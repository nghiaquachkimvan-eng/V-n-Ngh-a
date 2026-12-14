import { generateSecret, generateURI, verifySync } from 'otplib';
import QRCode from 'qrcode';

const ISSUER = 'MPMS Enterprise';

export function createTotpSecret(): string {
  return generateSecret();
}

export function buildTotpUri(accountLabel: string, secret: string): string {
  return generateURI({
    issuer: ISSUER,
    label: accountLabel,
    secret,
  });
}

export async function generateTotpQrDataUrl(uri: string): Promise<string> {
  return QRCode.toDataURL(uri, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
}

export function verifyTotpCode(code: string, secret: string): boolean {
  const cleaned = String(code ?? '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleaned)) return false;
  try {
    const result = verifySync({ token: cleaned, secret, epochTolerance: 30 });
    return Boolean(result && result.valid);
  } catch {
    return false;
  }
}
