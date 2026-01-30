import { Router } from "express";
import { z } from "zod";
import * as budgetController from "../controllers/budget.controller";
import { authenticate, validate } from "../middleware";

const router = Router();

// Validation schemas
const setBudgetSchema = z.object({
  body: z.object({
    amount: z.number().min(0, "Budget amount must be positive"),
    month: z.number().min(1).max(12).optional(),
    year: z.number().min(2020).max(2100).optional(),
  }),
  params: z.object({
    flatId: z.string().min(1),
  }),
});

// Routes
router.get("/flat/:flatId", authenticate, budgetController.getCurrentBudget);
router.get(
  "/flat/:flatId/history",
  authenticate,
  budgetController.getBudgetHistory,
);
router.put(
  "/flat/:flatId",
  authenticate,
  validate(setBudgetSchema),
  budgetController.setBudget,
);

export default router;
