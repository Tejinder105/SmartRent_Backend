import { Router } from "express";
import * as notificationController from "../controllers/notification.controller";
import { authenticate } from "../middleware";

const router = Router();

// Routes
router.get("/", authenticate, notificationController.getUserNotifications);
router.get(
  "/unread/count",
  authenticate,
  notificationController.getUnreadCount,
);
router.put("/:id/read", authenticate, notificationController.markAsRead);
router.put("/read/all", authenticate, notificationController.markAllAsRead);
router.delete("/:id", authenticate, notificationController.deleteNotification);
router.delete(
  "/read/all",
  authenticate,
  notificationController.deleteReadNotifications,
);

export default router;
