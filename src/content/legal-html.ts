import {
  DATA_SOURCES,
  DISCLAIMER,
  LEGAL_UPDATED,
  PRIVACY_SECTIONS,
  SUPPORT_SECTIONS,
  type LegalSection,
} from './legal';

/** Yasal metinlerin tek başına açılan HTML sayfaları (GitHub Pages'te privacy.html, support.html). */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const sections = (list: LegalSection[]) =>
  list.map((s) => `<h2>${esc(s.title)}</h2>\n${s.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('\n')}`).join('\n');

function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · GENIUS</title>
<style>
:root{--bg:#f4f1ea;--text:#1c1a17;--muted:#6b655b;--card:#ece7dd;--tint:#8c5517}
@media (prefers-color-scheme: dark){:root{--bg:#141311;--text:#eee9df;--muted:#a39c8f;--card:#1d1c19;--tint:#e0b06e}}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
h1,h2{font-family:Georgia,"Times New Roman",serif;font-weight:500}
main{max-width:720px;margin:0 auto;padding:32px 16px 64px}
h1{font-size:28px;margin:0 0 4px}h2{font-size:19px;margin:28px 0 6px}
p,li{color:var(--muted)}a{color:var(--tint)}
.brand{display:inline-block;transform:rotate(-4deg);font-weight:900;font-style:italic;letter-spacing:.5px;color:var(--tint)}
.note{background:var(--card);border-radius:8px;padding:14px 16px;margin-top:20px}
.updated{font-size:14px;color:var(--muted)}
</style>
</head>
<body><main>
<div class="brand">GENIUS</div>
<h1>${esc(title)}</h1>
<div class="updated">Son güncelleme: ${esc(LEGAL_UPDATED)}</div>
${body}
</main></body></html>
`;
}

export function privacyHtml(): string {
  const sources = `<h2>Veri kaynakları</h2>\n<ul>\n${DATA_SOURCES.map(
    (d) => `<li><a href="${esc(d.url)}">${esc(d.name)}</a>: ${esc(d.use)}</li>`,
  ).join('\n')}\n</ul>`;
  return page(
    'Gizlilik politikası',
    `${sections(PRIVACY_SECTIONS)}\n${sources}\n<div class="note">${esc(DISCLAIMER)}</div>`,
  );
}

export function supportHtml(): string {
  return page(
    'Destek',
    `${sections(SUPPORT_SECTIONS)}\n<p><a href="./privacy.html">Gizlilik politikası</a> · <a href="./">Web sürümü</a></p>\n<div class="note">${esc(DISCLAIMER)}</div>`,
  );
}
