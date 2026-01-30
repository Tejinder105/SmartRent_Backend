import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { AppError, asyncHandler } from "../middleware/errorHandler";
import { sendCreated, sendSuccess } from "../utils/response";

// Get user payments
export const getUserPayments = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const { status, limit } = req.query;

    const where: any = { userId };
    if (status) where.status = status;

    const payments = await prisma.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit ? parseInt(limit as string) : 50,
    });

    sendSuccess(res, payments);
  },
);

// Get outstanding dues
export const getOutstandingDues = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.user!.id;

    // Get unpaid bill splits
    const billDues = await prisma.billSplit.findMany({
      where: {
        userId,
        isPaid: false,
      },
      include: {
        bill: {
          select: {
            id: true,
            title: true,
            category: true,
            dueDate: true,
          },
        },
      },
    });

    // Get unpaid expense participations
    const expenseDues = await prisma.expenseParticipant.findMany({
      where: {
        userId,
        isPaid: false,
      },
      include: {
        expense: {
          select: {
            id: true,
            title: true,
            category: true,
          },
        },
      },
    });

    const totalDue =
      billDues.reduce((sum, d) => sum + d.amount, 0) +
      expenseDues.reduce((sum, d) => sum + d.share, 0);

    sendSuccess(res, {
      billDues,
      expenseDues,
      totalDue,
      totalItems: billDues.length + expenseDues.length,
    });
  },
);

// Create payment
export const createPayment = asyncHandler(
  async (req: Request, res: Response) => {
    const { amount, paymentMethod, description } = req.body;
    const userId = req.user!.id;

    const payment = await prisma.payment.create({
      data: {
        amount,
        paymentMethod,
        description,
        userId,
      },
    });

    sendCreated(res, payment, "Payment created successfully");
  },
);

// Process payment
export const processPayment = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const { status } = req.body;
    const userId = req.user!.id;

    const payment = await prisma.payment.findUnique({
      where: { id },
    });

    if (!payment) {
      throw new AppError("Payment not found", 404);
    }

    if (payment.userId !== userId) {
      throw new AppError("Access denied", 403);
    }

    const updatedPayment = await prisma.payment.update({
      where: { id },
      data: {
        status: status || "completed",
        processedAt: new Date(),
      },
    });

    sendSuccess(res, updatedPayment, "Payment processed successfully");
  },
);

// Update payment
export const updatePayment = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const { amount, paymentMethod, description, status } = req.body;
    const userId = req.user!.id;

    const payment = await prisma.payment.findUnique({
      where: { id },
    });

    if (!payment) {
      throw new AppError("Payment not found", 404);
    }

    if (payment.userId !== userId) {
      throw new AppError("Access denied", 403);
    }

    const updatedPayment = await prisma.payment.update({
      where: { id },
      data: {
        amount: amount ?? payment.amount,
        paymentMethod: paymentMethod ?? payment.paymentMethod,
        description: description ?? payment.description,
        status: status ?? payment.status,
      },
    });

    sendSuccess(res, updatedPayment, "Payment updated successfully");
  },
);

// Delete payment
export const deletePayment = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const userId = req.user!.id;

    const payment = await prisma.payment.findUnique({
      where: { id },
    });

    if (!payment) {
      throw new AppError("Payment not found", 404);
    }

    if (payment.userId !== userId) {
      throw new AppError("Access denied", 403);
    }

    await prisma.payment.delete({ where: { id } });

    sendSuccess(res, null, "Payment deleted successfully");
  },
);

// Get payment stats
export const getPaymentStats = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.user!.id;

    const [totalPayments, byStatus, recentPayments] = await Promise.all([
      prisma.payment.aggregate({
        where: { userId },
        _sum: { amount: true },
        _count: true,
      }),
      prisma.payment.groupBy({
        by: ["status"],
        where: { userId },
        _sum: { amount: true },
        _count: true,
      }),
      prisma.payment.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);

    sendSuccess(res, {
      totalAmount: totalPayments._sum.amount || 0,
      totalCount: totalPayments._count,
      byStatus: byStatus.reduce(
        (acc, s) => {
          acc[s.status] = {
            amount: s._sum.amount || 0,
            count: s._count,
          };
          return acc;
        },
        {} as Record<string, { amount: number; count: number }>,
      ),
      recentPayments,
    });
  },
);
