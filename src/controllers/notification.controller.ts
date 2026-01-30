import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { AppError, asyncHandler } from "../middleware/errorHandler";
import { sendNoContent, sendSuccess } from "../utils/response";

// Get user notifications
export const getUserNotifications = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const { limit, isRead } = req.query;

    const where: any = { userId };
    if (isRead !== undefined) {
      where.isRead = isRead === "true";
    }

    const notifications = await prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit ? parseInt(limit as string) : 50,
    });

    sendSuccess(res, notifications);
  },
);

// Get unread count
export const getUnreadCount = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.user!.id;

    const count = await prisma.notification.count({
      where: {
        userId,
        isRead: false,
      },
    });

    sendSuccess(res, { count });
  },
);

// Mark notification as read
export const markAsRead = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const userId = req.user!.id;

  const notification = await prisma.notification.findUnique({
    where: { id },
  });

  if (!notification) {
    throw new AppError("Notification not found", 404);
  }

  if (notification.userId !== userId) {
    throw new AppError("Access denied", 403);
  }

  const updated = await prisma.notification.update({
    where: { id },
    data: { isRead: true },
  });

  sendSuccess(res, updated);
});

// Mark all notifications as read
export const markAllAsRead = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.user!.id;

    const result = await prisma.notification.updateMany({
      where: {
        userId,
        isRead: false,
      },
      data: { isRead: true },
    });

    sendSuccess(
      res,
      { count: result.count },
      `${result.count} notifications marked as read`,
    );
  },
);

// Delete notification
export const deleteNotification = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const userId = req.user!.id;

    const notification = await prisma.notification.findUnique({
      where: { id },
    });

    if (!notification) {
      throw new AppError("Notification not found", 404);
    }

    if (notification.userId !== userId) {
      throw new AppError("Access denied", 403);
    }

    await prisma.notification.delete({ where: { id } });

    sendNoContent(res);
  },
);

// Delete all read notifications
export const deleteReadNotifications = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.user!.id;

    const result = await prisma.notification.deleteMany({
      where: {
        userId,
        isRead: true,
      },
    });

    sendSuccess(
      res,
      { count: result.count },
      `${result.count} read notifications deleted`,
    );
  },
);

// Utility: Create notification (for internal use)
export const createNotification = async (
  userId: string,
  type: string,
  title: string,
  message: string,
  data?: any,
) => {
  return prisma.notification.create({
    data: {
      userId,
      type,
      title,
      message,
      data,
    },
  });
};
