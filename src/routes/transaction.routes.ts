import { Router } from "express";
import { z } from "zod";
import * as transactionController from "../controllers/transaction.controller";
import { authenticate, validate } from "../middleware";

const router = Router();

// Validation schemas
const payDuesSchema = z.object({
  body: z.object({
    billSplitIds: z.array(z.string()).min(1, "At least one split ID required"),
    paymentMethod: z.string().optional(),
    note: z.string().optional(),
  }),
});

const createTransactionSchema = z.object({
  body: z.object({
    amount: z.number().positive("Amount must be positive"),
    type: z.enum(["manual", "adjustment"]).optional(),
    toUserId: z.string().optional(),
    paymentMethod: z.string().optional(),
    note: z.string().optional(),
  }),
  params: z.object({
    flatId: z.string().min(1),
  }),
});

// Routes
router.post(
  "/pay",
  authenticate,
  validate(payDuesSchema),
  transactionController.payDues,
);
router.post(
  "/flats/:flatId",
  authenticate,
  validate(createTransactionSchema),
  transactionController.createTransaction,
);
router.get(
  "/flats/:flatId",
  authenticate,
  transactionController.getFlatTransactions,
);
router.get(
  "/flats/:flatId/summary",
  authenticate,
  transactionController.getTransactionSummary,
);
router.get("/user", authenticate, transactionController.getUserTransactions);

export default router;
