// Opens a printable receipt for one recorded payment. The receipt shows only what the server
// recorded; it is printed from the browser.

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (value) => `BDT ${Number(value || 0).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function printReceipt(receipt) {
  const rows = [
    ["Receipt number", receipt.receiptNo],
    ["Payment date", receipt.paidAt],
    ["Student", `${receipt.studentName} (${receipt.studentId})`],
    ["Invoice", `${receipt.invoiceNo} · ${receipt.title}`],
    ["Amount paid", money(receipt.amount)],
    ["Payment method", receipt.paymentMethod],
    ["Reference", receipt.referenceNo || "-"],
    ["Invoice amount", money(receipt.invoiceAmount)],
    ["Paid to date", money(receipt.paidToDate)],
    ["Balance after this payment", money(receipt.balanceAfter)],
  ];
  const win = window.open("", "_blank", "width=720,height=820");
  if (!win) return false;
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(receipt.receiptNo)}</title>
<style>body{font-family:Arial,sans-serif;color:#172033;margin:32px}h1{font-size:22px;margin:0}p{color:#667085}
table{width:100%;border-collapse:collapse;margin-top:20px}td{padding:9px 6px;border-bottom:1px solid #e4e7ec}td:first-child{color:#667085;width:42%}
.foot{margin-top:28px;font-size:12px;color:#667085}</style></head><body>
<h1>Greenfield College · Payment receipt</h1><p>Recorded on ${escapeHtml(receipt.recordedAt || receipt.paidAt)}</p>
<table>${rows.map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(v)}</td></tr>`).join("")}</table>
<p class="foot">This receipt is generated from the payment record held by the college.</p>
<script>window.onload=function(){window.print();}</script></body></html>`);
  win.document.close();
  return true;
}
