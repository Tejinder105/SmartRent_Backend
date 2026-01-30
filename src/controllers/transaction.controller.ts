import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { AppError, asyncHandler } from "../middleware/errorHandler";
import { sendCreated, sendSuccess } from "../utils/response";

// Pay dues (batch payment)
export const payDues = asyncHandler(async (req: Request, res: Response) => {
  const { billSplitIds, paymentMethod, note } = req.body;
  const userId = req.user!.id;

  if (!billSplitIds || billSplitIds.length === 0) {
    throw new AppError("No bill splits selected for payment", 400);
  }

  // Get the splits and verify ownership
  const splits = await prisma.billSplit.findMany({
    where: {
      id: { in: billSplitIds },
      userId,
      isPaid: false,
    },
    include: {
      bill: true,
    },
  });

  if (splits.length === 0) {
    throw new AppError("No valid unpaid splits found", 404);
  }

  const flatId = splits[0].bill.flatId;
  const totalAmount = splits.reduce((sum, split) => sum + split.amount, 0);

  // Update splits to paid
  await prisma.billSplit.updateMany({
    where: { id: { in: billSplitIds } },
    data: { isPaid: true, paidAt: new Date() },
  });

  // Create transaction record
  const transaction = await prisma.transaction.create({
    data: {
      amount: totalAmount,
      type: "bill_payment",
      paymentMethod,
      note,
      flatId,
      fromUserId: userId,
    },
    include: {
      fromUser: {
        select: { id: true, userName: true },
      },
    },
  });

  // Update bill statuses
  for (const split of splits) {
    const bill = await prisma.bill.findUnique({
      where: { id: split.billId },
      include: { splits: true },
    });

    if (bill) {
      const allPaid = bill.splits.every(
        (s) => billSplitIds.includes(s.id) || s.isPaid,
      );
      const anyPaid = bill.splits.some(
        (s) => billSplitIds.includes(s.id) || s.isPaid,
      );

      await prisma.bill.update({
        where: { id: bill.id },
        data: {
          status: allPaid ? "paid" : anyPaid ? "partial" : "pending",
        },
      });
    }
  }

  sendCreated(
    res,
    {
      transaction,
      paidSplits: splits.length,
      totalAmount,
    },
    "Payment recorded successfully",
  );
});

// Create manual transaction
export const createTransaction = asyncHandler(
  async (req: Request, res: Response) => {
    const { flatId } = req.params;
    const { amount, type, toUserId, paymentMethod, note } = req.body;
    const userId = req.user!.id;

    if (req.user!.flatId !== flatId) {
      throw new AppError("You are not a member of this flat", 403);
    }

    const transaction = await prisma.transaction.create({
      data: {
        amount,
        type: type || "manual",
        paymentMethod,
        note,
        flatId,
        fromUserId: userId,
        toUserId,
      },
      include: {
        fromUser: {
          select: { id: true, userName: true },
        },
        toUser: {
          select: { id: true, userName: true },
        },
      },
    });

    sendCreated(res, transaction, "Transaction created successfully");
  },
);

// Get flat transactions
export const getFlatTransactions = asyncHandler(
  async (req: Request, res: Response) => {
    const { flatId } = req.params;
    const { startDate, endDate, userId, type } = req.query;

    if (req.user!.flatId !== flatId) {
      throw new AppError("You are not a member of this flat", 403);
    }

    const where: any = { flatId };

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) where.createdAt.lte = new Date(endDate as string);
    }
    if (userId) where.fromUserId = userId;
    if (type) where.type = type;

    const transactions = await prisma.transaction.findMany({
      where,
      include: {
        fromUser: {
          select: { id: true, userName: true },
        },
        toUser: {
          select: { id: true, userName: true },
        },
        bill: {
          select: { id: true, title: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    sendSuccess(res, transactions);
  },
);

// Get transaction summary
export const getTransactionSummary = asyncHandler(
  async (req: Request, res: Response) => {
    const { flatId } = req.params;
    const { startDate, endDate } = req.query;

    if (req.user!.flatId !== flatId) {
      throw new AppError("You are not a member of this flat", 403);
    }

    const where: any = { flatId };
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) where.createdAt.lte = new Date(endDate as string);
    }

    const transactions = await prisma.transaction.findMany({
      where,
      include: {
        fromUser: {
          select: { id: true, userName: true },
        },
      },
    });

    const totalAmount = transactions.reduce((sum, t) => sum + t.amount, 0);
    const byType = transactions.reduce(
      (acc, t) => {
        acc[t.type] = (acc[t.type] || 0) + t.amount;
        return acc;
      },
      {} as Record<string, number>,
    );

    const byUser = transactions.reduce(
      (acc, t) => {
        const userName = t.fromUser.userName;
        acc[userName] = (acc[userName] || 0) + t.amount;
        return acc;
      },
      {} as Record<string, number>,
    );

    sendSuccess(res, {
      totalAmount,
      transactionCount: transactions.length,
      byType,
      byUser,
    });
  },
);

// Get user's transactions
export const getUserTransactions = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const { startDate, endDate } = req.query;

    const where: any = {
      OR: [{ fromUserId: userId }, { toUserId: userId }],
    };

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) where.createdAt.lte = new Date(endDate as string);
    }

    const transactions = await prisma.transaction.findMany({
      where,
      include: {
        fromUser: {
          select: { id: true, userName: true },
        },
        toUser: {
          select: { id: true, userName: true },
        },
        bill: {
          select: { id: true, title: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    sendSuccess(res, transactions);
  },
);
