import * as net from 'net';
import * as tls from 'tls';

export interface OtpEmailPayload {
  to: string;
  otp: string;
  companyName: string;
  logoUrl?: string | null;
  expiresMinutes: number;
}

export interface EmailSendResult {
  sent: boolean;
  provider: 'brevo' | 'resend' | 'smtp' | 'none';
  error?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildOtpEmailHtml(payload: OtpEmailPayload): string {
  const safeName = escapeHtml(payload.companyName);
  const safeLogoUrl =
    payload.logoUrl && /^https?:\/\//i.test(payload.logoUrl)
      ? escapeHtml(payload.logoUrl)
      : '';
  const logoHtml = safeLogoUrl
    ? `<img src="${safeLogoUrl}" alt="${safeName}" style="max-height:48px;max-width:180px;object-fit:contain;margin-bottom:16px;" />`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="height:5px;background:#E2136E;"></td>
    </tr>
    <tr>
      <td style="padding:28px 32px;">
        ${logoHtml}
        <h1 style="margin:0 0 8px;font-size:20px;font-weight:800;color:#0f172a;">Password Reset Code</h1>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#475569;">
          Use the 6-digit verification code below to reset your <strong>${safeName}</strong> account password.
        </p>
        <div style="margin:24px 0;padding:18px;border-radius:12px;background:#fdf2f8;border:1px solid #fbcfe8;text-align:center;">
          <span style="font-size:32px;font-weight:800;letter-spacing:10px;color:#E2136E;font-family:'Courier New',monospace;">${payload.otp}</span>
        </div>
        <p style="margin:0 0 12px;font-size:13px;color:#334155;">
          This code expires in <strong>${payload.expiresMinutes} minutes</strong> and can only be used once.
        </p>
        <div style="margin-top:20px;padding:12px 14px;border-radius:10px;background:#f1f5f9;font-size:12px;line-height:1.5;color:#475569;">
          <strong>Security Notice:</strong> Never share this code with anyone. If you did not request a password reset, you can safely ignore this email.
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding:16px 32px;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;text-align:center;">
        &copy; ${new Date().getFullYear()} ${safeName}. Automated security email.
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildOtpEmailText(payload: OtpEmailPayload): string {
  return [
    `${payload.companyName} — Password Reset Code`,
    '',
    `Your 6-digit verification code is: ${payload.otp}`,
    '',
    `This code expires in ${payload.expiresMinutes} minutes and can only be used once.`,
    'Security Notice: Never share this code with anyone.',
    'If you did not request a password reset, please ignore this email.',
  ].join('\n');
}

function readSmtpResponse(socket: net.Socket | tls.TLSSocket): Promise<string> {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/).filter(Boolean);
      const last = lines[lines.length - 1] ?? '';
      if (/^\d{3} /.test(last)) {
        cleanup();
        resolve(buffer);
      }
    };
    const onErr = (err: Error) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      socket.off('data', onData);
      socket.off('error', onErr);
    };
    socket.on('data', onData);
    socket.on('error', onErr);
  });
}

function stripHeaderBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

async function sendViaSmtp(payload: {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  let socket: net.Socket | tls.TLSSocket = payload.secure
    ? tls.connect({ host: payload.host, port: payload.port, servername: payload.host })
    : net.createConnection({ host: payload.host, port: payload.port });

  const attachTimeout = (s: net.Socket | tls.TLSSocket) => {
    s.setTimeout(12_000, () => {
      s.destroy(new Error('SMTP connection timed out'));
    });
  };
  attachTimeout(socket);

  const cmd = async (line: string, expectCodePrefix: string[]) => {
    socket.write(`${line}\r\n`);
    const resp = await readSmtpResponse(socket);
    if (!expectCodePrefix.some((p) => resp.startsWith(p))) {
      throw new Error(`SMTP error for command: ${resp.trim().slice(0, 120)}`);
    }
    return resp;
  };

  try {
    const greeting = await readSmtpResponse(socket);
    if (!greeting.startsWith('220')) {
      throw new Error(`SMTP greeting failed: ${greeting.trim().slice(0, 120)}`);
    }
    const ehloResp = await cmd(`EHLO localhost`, ['250']);

    // Upgrade plaintext SMTP connections (e.g., port 587) via STARTTLS when advertised
    if (!payload.secure && /\bSTARTTLS\b/i.test(ehloResp)) {
      await cmd('STARTTLS', ['220']);
      socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
        const tlsSocket = tls.connect(
          { socket: socket as net.Socket, servername: payload.host },
          () => resolve(tlsSocket),
        );
        tlsSocket.once('error', reject);
      });
      attachTimeout(socket);
      await cmd(`EHLO localhost`, ['250']);
    }

    if (payload.user && payload.pass) {
      await cmd('AUTH LOGIN', ['334']);
      await cmd(Buffer.from(payload.user).toString('base64'), ['334']);
      await cmd(Buffer.from(payload.pass).toString('base64'), ['235']);
    }
    const safeFrom = stripHeaderBreaks(payload.from);
    const safeTo = stripHeaderBreaks(payload.to);
    const safeSubject = stripHeaderBreaks(payload.subject);
    const envelopeFrom = (safeFrom.match(/<([^>]+)>/)?.[1] ?? safeFrom).trim();
    await cmd(`MAIL FROM:<${envelopeFrom}>`, ['250']);
    await cmd(`RCPT TO:<${safeTo}>`, ['250', '251']);
    await cmd('DATA', ['354']);

    const boundary = `----=_Part_${Date.now().toString(16)}`;
    const mime = [
      `From: ${safeFrom}`,
      `To: ${safeTo}`,
      `Subject: ${safeSubject}`,
      `MIME-Version: 1.0`,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      `Content-Type: text/plain; charset="UTF-8"`,
      `Content-Transfer-Encoding: 8bit`,
      '',
      payload.text,
      '',
      `--${boundary}`,
      `Content-Type: text/html; charset="UTF-8"`,
      `Content-Transfer-Encoding: 8bit`,
      '',
      payload.html,
      '',
      `--${boundary}--`,
      `.`,
      '',
    ].join('\r\n');
    await cmd(mime, ['250']);
    socket.write('QUIT\r\n');
  } finally {
    socket.end();
  }
}

export function isPasswordResetEmailConfigured(): boolean {
  if (process.env.BREVO_API_KEY?.trim() || process.env.RESEND_API_KEY?.trim()) {
    return true;
  }
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  return Boolean(host && user && pass);
}

function parseFromHeader(rawFrom: string, fallbackName: string): { name: string; email: string } {
  const m = rawFrom.match(/^(.*?)<([^>]+)>/);
  if (m) {
    return {
      name: m[1].trim().replace(/^["']|["']$/g, '') || fallbackName,
      email: m[2].trim(),
    };
  }
  return { name: fallbackName, email: rawFrom.trim() };
}

export async function sendPasswordResetOtpEmail(
  payload: OtpEmailPayload,
): Promise<EmailSendResult> {
  const subject = stripHeaderBreaks(`${payload.companyName} — Password Reset Code`);
  const html = buildOtpEmailHtml(payload);
  const text = buildOtpEmailText(payload);

  const fromAddr =
    process.env.BREVO_FROM?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    process.env.EMAIL_FROM?.trim() ||
    `${payload.companyName} <no-reply@flyforeign.info>`;

  // 1. Prefer Brevo HTTP API when BREVO_API_KEY is configured (works over HTTPS 443 everywhere)
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  if (brevoKey) {
    try {
      const sender = parseFromHeader(fromAddr, payload.companyName);
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender,
          to: [{ email: payload.to }],
          subject,
          htmlContent: html,
          textContent: text,
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return {
          sent: false,
          provider: 'brevo',
          error: `Brevo HTTP ${res.status}: ${errText.slice(0, 120)}`,
        };
      }
      return { sent: true, provider: 'brevo' };
    } catch (err) {
      return {
        sent: false,
        provider: 'brevo',
        error: err instanceof Error ? err.message : 'Brevo request failed',
      };
    }
  }

  // 2. Resend HTTP API fallback when configured
  const resendKey = process.env.RESEND_API_KEY?.trim();

  if (resendKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [payload.to],
          subject,
          html,
          text,
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return {
          sent: false,
          provider: 'resend',
          error: `Resend HTTP ${res.status}: ${errText.slice(0, 120)}`,
        };
      }
      return { sent: true, provider: 'resend' };
    } catch (err) {
      return {
        sent: false,
        provider: 'resend',
        error: err instanceof Error ? err.message : 'Resend request failed',
      };
    }
  }

  // 2. Fallback to environment-based SMTP (works with Gmail App Password, Brevo, Zoho, etc.)
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT ?? 465);
  const user = process.env.SMTP_USER?.trim() ?? '';
  const pass = process.env.SMTP_PASS?.trim() ?? '';
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === 'true'
      : port === 465;

  if (host && user && pass) {
    try {
      await sendViaSmtp({
        host,
        port,
        secure,
        user,
        pass,
        from: fromAddr,
        to: payload.to,
        subject,
        text,
        html,
      });
      return { sent: true, provider: 'smtp' };
    } catch (err) {
      return {
        sent: false,
        provider: 'smtp',
        error: err instanceof Error ? err.message : 'SMTP delivery failed',
      };
    }
  }

  // 3. Not configured — NEVER pretend email was sent
  return {
    sent: false,
    provider: 'none',
    error: 'Email delivery is not configured (set BREVO_API_KEY, RESEND_API_KEY, or SMTP_HOST/SMTP_USER/SMTP_PASS).',
  };
}
