// Opens a printable page (A4) in a new window and starts the print dialog, where it can also be
// saved as a PDF. Used for the transcript, admit card and ID card. No PDF library needed.
export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const BASE_CSS = `
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Inter", "Segoe UI", Arial, sans-serif; color: #15241e; font-size: 12px; }
  .doc-head { display: flex; align-items: center; gap: 14px; padding-bottom: 12px; margin-bottom: 16px; border-bottom: 3px solid #0f3b2e; }
  .doc-mark { width: 44px; height: 44px; border-radius: 10px; background: #0f3b2e; color: #f3b54f; display: grid; place-items: center; font-weight: 800; font-size: 22px; }
  .doc-head h1 { margin: 0; font-size: 20px; color: #0f3b2e; }
  .doc-head p { margin: 2px 0 0; color: #5b6b64; }
  .doc-title { margin-left: auto; text-align: right; }
  .doc-title strong { display: block; font-size: 15px; letter-spacing: .06em; text-transform: uppercase; }
  .doc-title span { color: #5b6b64; }
  h2 { font-size: 13px; margin: 18px 0 8px; color: #0f3b2e; text-transform: uppercase; letter-spacing: .05em; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 6px 8px; border: 1px solid #d6e1db; text-align: left; }
  th { background: #eef3f0; font-size: 11px; }
  td.num, th.num { text-align: right; }
  .info { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px 24px; padding: 10px 12px; border: 1px solid #d6e1db; border-radius: 8px; background: #f7faf8; }
  .info div span { color: #5b6b64; }
  .summary { display: flex; gap: 12px; margin-top: 10px; }
  .summary div { flex: 1; padding: 10px; border: 1px solid #d6e1db; border-radius: 8px; text-align: center; }
  .summary strong { display: block; font-size: 18px; color: #0f3b2e; }
  .sign { display: flex; justify-content: space-between; margin-top: 46px; }
  .sign div { width: 30%; padding-top: 6px; border-top: 1px solid #15241e; text-align: center; color: #5b6b64; }
  .foot { margin-top: 24px; color: #8a9993; font-size: 10px; text-align: center; }
  .note { margin-top: 12px; padding: 8px 10px; border-left: 3px solid #e9a23b; background: #fcf0db; }
`;

export function printDocument({ title, heading, subtitle = "", body, css = "" }) {
  const win = window.open("", "_blank", "width=900,height=1000");
  if (!win) return false;
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${BASE_CSS}${css}</style></head><body>
    <div class="doc-head"><div class="doc-mark">G</div><div><h1>Greenfield University</h1><p>Office of the Controller of Examinations</p></div>
    <div class="doc-title"><strong>${esc(heading)}</strong><span>${esc(subtitle)}</span></div></div>
    ${body}
    <p class="foot">Generated ${esc(new Date().toLocaleString("en-GB"))} from the Greenfield student portal.</p>
    </body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 350);
  return true;
}
