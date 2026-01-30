import { Router } from "express";
import { z } from "zod";
import * as billController from "../controllers/bill.controller";
import { authenticate, validate } from "../middleware";

const router = Router();

// Validation schemas
const createBillSchema = z.object({
  body: z.object({
    title: z.string().min(1, "Title is required"),
    description: z.string().optional(),
    amount: z.number().positive("Amount must be positive"),
    category: z.enum([
      "utilities",
      "rent",
      "groceries",
      "maintenance",
      "internet",
      "other",
    ]),
    dueDate: z.string().optional(),
    splitType: z.enum(["equal", "custom"]).optional(),
    customSplits: z
      .array(
        z.object({
          userId: z.string(),
          amount: z.number().positive(),
        }),
      )
      .optional(),
  }),
  params: z.object({
    flatId: z.string().min(1),
  }),
});

const updateBillSchema = z.object({
  body: z.object({
    title: z.string().min(1).optional(),
    description: z.string().optional(),
    amount: z.number().positive().optional(),
    category: z.string().optional(),
    dueDate: z.string().optional(),
    status: z.enum(["pending", "partial", "paid"]).optional(),
  }),
  params: z.object({
    id: z.string().min(1),
  }),
});

// Routes
router.post(
  "/flats/:flatId/bills",
  authenticate,
  validate(createBillSchema),
  billController.createBill,
);
router.get("/flats/:flatId/bills", authenticate, billController.getFlatBills);
router.get("/dues", authenticate, billController.getUserDues);
router.get("/:id", authenticate, billController.getBill);
router.put(
  "/:id",
  authenticate,
  validate(updateBillSchema),
  billController.updateBill,
);
router.delete("/:id", authenticate, billController.deleteBill);
router.post("/:id/mark-paid", authenticate, billController.markBillPaid);
router.post("/scan", authenticate, billController.scanBill);

export default router;
