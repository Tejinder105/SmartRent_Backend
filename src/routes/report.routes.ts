import { Router } from "express";
import * as reportController from "../controllers/report.controller";
import { authenticate } from "../middleware";

const router = Router();

// V2 Report Routes
router.get(
  "/flats/:flatId/complete",
  authenticate,
  reportController.getCompleteReport,
);
router.get(
  "/flats/:flatId/dashboard",
  authenticate,
  reportController.getDashboardSummary,
);
router.get(
  "/flats/:flatId/forecast",
  authenticate,
  reportController.getForecast,
);
router.get(
  "/flats/:flatId/categories",
  authenticate,
  reportController.getCategoryAnalysis,
);
router.get(
  "/flats/:flatId/export",
  authenticate,
  reportController.exportReport,
);
router.post(
  "/flats/:flatId/invalidate-cache",
  authenticate,
  reportController.invalidateCache,
);

export default router;
