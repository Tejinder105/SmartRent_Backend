import { Router } from "express";

// Import all route modules
import authRoutes from "./auth.routes";
import billRoutes from "./bill.routes";
import budgetRoutes from "./budget.routes";
import expenseRoutes from "./expense.routes";
import flatRoutes from "./flat.routes";
import notificationRoutes from "./notification.routes";
import paymentRoutes from "./payment.routes";
import reportRoutes from "./report.routes";
import transactionRoutes from "./transaction.routes";

// Create route aggregators for different API versions
export const createApiRouter = () => {
  const router = Router();

  // Default API routes (/api)
  router.use("/auth", authRoutes);
  router.use("/flats", flatRoutes);
  router.use("/bills", billRoutes);
  router.use("/transactions", transactionRoutes);
  router.use("/notifications", notificationRoutes);
  router.use("/budgets", budgetRoutes);

  return router;
};

export const createV1Router = () => {
  const router = Router();

  // V1 API routes (/api/v1)
  router.use("/payments", paymentRoutes);

  return router;
};

export const createV2Router = () => {
  const router = Router();

  // V2 API routes (/api/v2)
  router.use("/expenses", expenseRoutes);
  router.use("/reports", reportRoutes);

  return router;
};

export {
    authRoutes, billRoutes, budgetRoutes, expenseRoutes, flatRoutes, notificationRoutes, paymentRoutes,
    reportRoutes, transactionRoutes
};

