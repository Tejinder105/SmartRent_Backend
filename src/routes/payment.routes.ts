import { Router } from "express";
import { z } from "zod";
import * as paymentController from "../controllers/payment.controller";
import { authenticate, validate } from "../middleware";

const router = Router();

// Validation schemas
const createPaymentSchema = z.object({
  body: z.object({
    amount: z.number().positive("Amount must be positive"),
    paymentMethod: z.string().optional(),
    description: z.string().optional(),
  }),
});

const processPaymentSchema = z.object({
  body: z.object({
    status: z.enum(["processing", "completed", "failed"]).optional(),
  }),
  params: z.object({
    id: z.string().min(1),
  }),
});

// V1 Routes
router.get("/", authenticate, paymentController.getUserPayments);
router.get("/outstanding", authenticate, paymentController.getOutstandingDues);
router.get("/stats", authenticate, paymentController.getPaymentStats);
router.post(
  "/",
  authenticate,
  validate(createPaymentSchema),
  paymentController.createPayment,
);
router.post(
  "/:id/process",
  authenticate,
  validate(processPaymentSchema),
  paymentController.processPayment,
);
router.put("/:id", authenticate, paymentController.updatePayment);
router.delete("/:id", authenticate, paymentController.deletePayment);

export default router;
