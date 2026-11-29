
const express = require("express");
const router = express.Router();

const {
  getAllFees,
  createFee,
  recordFeePayment,
  deleteFee,
  getMyFees,
  listFeeTypes,
  createFeeType,
  updateFeeType,
  getPaymentReceipt,
  getMyPaymentReceipt,
  getFeeReport,
  createAdjustment,
  createSemesterFees,
} = require("../controllers/feeController");

const {
  requireAuth,
  requireRole,
  requirePermission,
} = require("../middleware/authMiddleware");

const {
  requireStudent,
} = require("../controllers/leaveController");

// Staff: view all fee invoices.
router.get(
  "/fees",
  requireAuth,
  requirePermission("fees.manage"),
  getAllFees
);

// Staff: create a fee invoice.
router.post(
  "/fees",
  requireAuth,
  requirePermission("fees.manage"),
  createFee
);

// Staff: record a payment.
router.post(
  "/fees/:id/payments",
  requireAuth,
  requirePermission("fees.manage"),
  recordFeePayment
);

// Staff: delete an invoice.
router.delete(
  "/fees/:id",
  requireAuth,
  requirePermission("fees.manage"),
  deleteFee
);

// Student: view own fee invoices.
router.get("/my/fees", requireAuth, requireStudent, getMyFees);
router.get("/my/fees/payments/:paymentId/receipt", requireAuth, requireStudent, getMyPaymentReceipt);

// Administrator: fee categories, receipts and the financial report.
const feeAdmin = [requireAuth, requireRole("admin"), requirePermission("fees.manage")];
router.get("/fee-types", ...feeAdmin, listFeeTypes);
router.post("/fee-types", ...feeAdmin, createFeeType);
router.put("/fee-types/:id", ...feeAdmin, updateFeeType);
router.get("/fees/report", ...feeAdmin, getFeeReport);
router.post("/fees/semester", ...feeAdmin, createSemesterFees);
router.post("/fees/:id/adjustments", ...feeAdmin, createAdjustment);
router.get("/fees/payments/:paymentId/receipt", ...feeAdmin, getPaymentReceipt);

module.exports = router;
