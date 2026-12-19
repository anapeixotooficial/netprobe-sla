import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const rootDir = process.cwd();
const mdPath = path.join(rootDir, 'docs', 'manual', 'manual.md');
const htmlPath = path.join(rootDir, 'docs', 'manual', 'manual.html');
const pdfPath = path.join(rootDir, 'docs', 'manual', 'Manual-de-Uso.pdf');

async function buildManual() {
  if (!fs.existsSync(EDGE_PATH)) {
    throw new Error(`Microsoft Edge not found at ${EDGE_PATH}`);
  }

  const markdown = fs.readFileSync(mdPath, 'utf-8');
  const renderedBody = await marked.parse(markdown);

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Manual de Uso — NetProbe SLA</title>
  <style>
    @page {
      size: A4;
      margin: 22mm 18mm 22mm 18mm;
    }
    body {
      font-family: "Segoe UI", Roboto, Arial, sans-serif;
      color: #1e293b;
      font-size: 10.5pt;
      line-height: 1.62;
    }
    h1 {
      font-size: 22pt;
      color: #0f172a;
      border-bottom: 3px solid #0284c7;
      padding-bottom: 8px;
      margin-top: 0;
    }
    h2 {
      font-size: 14pt;
      color: #0369a1;
      margin-top: 24px;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 4px;
      page-break-after: avoid;
    }
    h3 {
      font-size: 11.5pt;
      color: #0f172a;
      margin-top: 16px;
      page-break-after: avoid;
    }
    p { margin: 8px 0; text-align: justify; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 14px 0;
      font-size: 9.5pt;
      page-break-inside: avoid;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 7px 9px;
      text-align: left;
    }
    th {
      background: #0f172a;
      color: #f8fafc;
    }
    tr:nth-child(even) td { background: #f8fafc; }
    code {
      font-family: Consolas, "Courier New", monospace;
      background: #f1f5f9;
      padding: 1px 4px;
      border-radius: 3px;
      font-size: 9.2pt;
      color: #0f172a;
    }
    pre {
      background: #0f172a;
      color: #e2e8f0;
      padding: 12px 14px;
      border-radius: 6px;
      overflow-x: auto;
      font-size: 8.8pt;
      line-height: 1.45;
      page-break-inside: avoid;
    }
    pre code {
      background: transparent;
      color: inherit;
      padding: 0;
    }
    ul, ol { padding-left: 22px; margin: 8px 0; }
    li { margin-bottom: 4px; }
    hr { border: none; border-top: 1px solid #cbd5e1; margin: 18px 0; }
  </style>
</head>
<body>
${renderedBody}
</body>
</html>`;

  fs.writeFileSync(htmlPath, html, 'utf-8');

  const fileUrl = 'file:///' + htmlPath.replace(/\\/g, '/');
  execFileSync(
    EDGE_PATH,
    [
      '--headless',
      '--disable-gpu',
      '--no-pdf-header-footer',
      `--print-to-pdf=${pdfPath}`,
      fileUrl,
    ],
    { stdio: 'pipe' },
  );

  // Clean up temporary HTML
  if (fs.existsSync(htmlPath)) {
    fs.unlinkSync(htmlPath);
  }

  const buf = fs.readFileSync(pdfPath);
  const header = buf.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    throw new Error(`Invalid PDF header: ${header}`);
  }
  const pageMatches = buf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? [];
  console.log(
    `[build-manual] Generated ${pdfPath} (${buf.length} bytes, ${pageMatches.length} pages)`,
  );
}

buildManual().catch((err) => {
  console.error('[build-manual] Error:', err);
  process.exit(1);
});
