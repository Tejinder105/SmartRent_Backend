import { Router } from "express";
import { z } from "zod";
import * as expenseController from "../controllers/expense.controller";
import { authenticate, validate } from "../middleware";

const router = Router();

// Validation schemas
const createExpenseSchema = z.object({
  body: z.object({
    flatId: z.string().min(1),
    type: z.enum(["shared", "split"]),
    title: z.string().min(1),
    description: z.string().optional(),
    amount: z.number().positive(),
    category: z.string().min(1),
    dueDate: z.string().optional(),
    participants: z
      .array(
        z.object({
          userId: z.string(),
          share: z.number().positive(),
        }),
      )
      .optional(),
  }),
});

const recordPaymentSchema = z.object({
  body: z.object({
    expenseType: z.enum(["bill", "expense"]),
    billSplitIds: z.array(z.string()).optional(),
    expenseId: z.string().optional(),
    participantUserId: z.string().optional(),
    paymentMethod: z.string().optional(),
    note: z.string().optional(),
  }),
});

// V2 Routes
router.get("/dues", authenticate, expenseController.getUserDues);
router.get(
  "/flats/:flatId/financials",
  authenticate,
  expenseController.getFinancialSummary,
);
router.post(
  "/",
  authenticate,
  validate(createExpenseSchema),
  expenseController.createExpense,
);
router.post(
  "/pay",
  authenticate,
  validate(recordPaymentSchema),
  expenseController.recordPayment,
);
router.get("/flat/:flatId", authenticate, expenseController.getExpenseHistory);

export default router;
