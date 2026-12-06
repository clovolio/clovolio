/**
 * Email (doc 01 §7.11, doc 05 §14): SMTP from SMTP_URL, one simple template —
 * ivory background, white card, logo text, one heading, 2 to 4 lines, one navy button.
 */
import nodemailer from 'nodemailer';

export interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

export function smtpMailer(smtpUrl: string, from: string): Mailer {
  const transport = nodemailer.createTransport(smtpUrl);
  return {
    async send(mail) {
      await transport.sendMail({ from, ...mail });
    },
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`); // not money

/** Colors mirror tokens.css (emails cannot use CSS variables). */
export function renderEmail(e: {
  lang: string;
  heading: string;
  lines: string[];
  button?: { label: string; url: string } | undefined;
  footer: string;
}): { html: string; text: string } {
  const button = e.button
    ? `<p style="margin:24px 0 0"><a href="${esc(e.button.url)}" style="display:inline-block;background:#14213D;color:#FFFFFF;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">${esc(e.button.label)}</a></p>`
    : '';
  const html = `<!doctype html><html lang="${esc(e.lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(e.heading)}</title></head>
<body style="margin:0;background:#FBF8F1;font-family:'Plus Jakarta Sans',Segoe UI,Roboto,Arial,sans-serif;color:#14213D">
<div style="max-width:520px;margin:0 auto;padding:32px 16px">
<p style="margin:0 0 16px;font-weight:800;font-size:18px">Clovolio</p>
<div style="background:#FFFFFF;border:1px solid #E6DFCF;border-radius:14px;padding:24px">
<h1 style="margin:0 0 12px;font-size:20px">${esc(e.heading)}</h1>
${e.lines.map((l) => `<p style="margin:0 0 8px;font-size:15px;line-height:1.5;color:#3B4660">${esc(l)}</p>`).join('\n')}
${button}
</div>
<p style="margin:16px 0 0;font-size:12px;color:#646B7D">${esc(e.footer)}</p>
</div></body></html>`;
  const text = [
    e.heading,
    '',
    ...e.lines,
    ...(e.button ? ['', `${e.button.label}: ${e.button.url}`] : []),
    '',
    e.footer,
  ].join('\n');
  return { html, text };
}
