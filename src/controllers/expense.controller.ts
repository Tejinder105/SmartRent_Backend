import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { AppError, asyncHandler } from "../middleware/errorHandler";
import { sendCreated, sendSuccess } from "../utils/response";

// Get user dues (both bills and expenses)
export const getUserDues = asyncHandler(async (req: Request, res: Response) => {
  const { flatId } = req.query;
  const userId = req.user!.id;

  if (!flatId) {
    throw new AppError("flatId is required", 400);
  }

  if (req.user!.flatId !== flatId) {
    throw new AppError("You are not a member of this flat", 403);
  }

  // Get unpaid bill splits
  const billSplits = await prisma.billSplit.findMany({
    where: {
      userId,
      isPaid: false,
      bill: { flatId: flatId as string },
    },
    include: {
      bill: {
        select: {
          id: true,
          title: true,
          description: true,
          category: true,
          dueDate: true,
          amount: true,
          status: true,
        },
      },
    },
  });

  // Get unpaid expense participations
  const expenseParticipations = await prisma.expenseParticipant.findMany({
    where: {
      userId,
      isPaid: false,
      expense: { flatId: flatId as string },
    },
    include: {
      expense: {
        select: {
          id: true,
          title: true,
          description: true,
          category: true,
          type: true,
          amount: true,
          status: true,
          createdAt: true,
        },
      },
    },
  });

  // Format bill dues
  const billDues = billSplits.map((split) => ({
    id: split.id,
    splitId: split.id, // BillSplit ID - needed for payment
    billId: split.bill.id, // Bill ID as string
    title: split.bill.title,
    description: split.bill.description,
    category: split.bill.category,
    dueDate: split.bill.dueDate,
    userAmount: split.amount,
    totalAmount: split.bill.amount,
    type: "bill",
  }));

  // Format expense dues
  const expenseDues = expenseParticipations.map((p) => ({
    id: p.id,
    expenseId: p.expense.id,
    title: p.expense.title,
    description: p.expense.description,
    category: p.expense.category,
    userAmount: p.share,
    totalAmount: p.expense.amount,
    type: "expense",
    createdAt: p.expense.createdAt,
  }));

  const totalBillDue = billDues.reduce((sum, d) => sum + d.userAmount, 0);
  const totalExpenseDue = expenseDues.reduce((sum, d) => sum + d.userAmount, 0);

  sendSuccess(res, {
    billDues,
    expenseDues,
    totalBillDue,
    totalExpenseDue,
    totalDue: totalBillDue + totalExpenseDue,
  });
});

// Get complete financial summary (V2 Star Endpoint)
export const getFinancialSummary = asyncHandler(
  async (req: Request, res: Response) => {
    const { flatId } = req.params;
    const { month, year } = req.query;

    if (req.user!.flatId !== flatId) {
      throw new AppError("You are not a member of this flat", 403);
    }

    const currentDate = new Date();
    const targetMonth = month
      ? parseInt(month as string)
      : currentDate.getMonth() + 1;
    const targetYear = year
      ? parseInt(year as string)
      : currentDate.getFullYear();

    const startDate = new Date(targetYear, targetMonth - 1, 1);
    const endDate = new Date(targetYear, targetMonth, 0, 23, 59, 59);

    // Get budget
    const budget = await prisma.budget.findUnique({
      where: {
        flatId_month_year: {
          flatId,
          month: targetMonth,
          year: targetYear,
        },
      },
    });

    // Get bills for the month
    const bills = await prisma.bill.findMany({
      where: {
        flatId,
        createdAt: {
          gte: startDate,
          lte: endDate,
        },
      },
      include: {
        splits: {
          where: { userId: req.user!.id },
        },
      },
    });

    // Get expenses for the month
    const expenses = await prisma.expense.findMany({
      where: {
        flatId,
        createdAt: {
          gte: startDate,
          lte: endDate,
        },
      },
      include: {
        participants: {
          where: { userId: req.user!.id },
        },
      },
    });

    // Get transactions
    const transactions = await prisma.transaction.findMany({
      where: {
        flatId,
        createdAt: {
          gte: startDate,
          lte: endDate,
        },
      },
      include: {
        fromUser: {
          select: { id: true, userName: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    });

    // Calculate totals
    const totalBillAmount = bills.reduce((sum, b) => sum + b.amount, 0);
    const totalExpenseAmount = expenses.reduce((sum, e) => sum + e.amount, 0);
    const totalSpent = totalBillAmount + totalExpenseAmount;

    // Calculate user's dues
    const billDues = bills.reduce((sum, b) => {
      const userSplit = b.splits.find((s) => s.userId === req.user!.id);
      return sum + (userSplit && !userSplit.isPaid ? userSplit.amount : 0);
    }, 0);

    const expenseDues = expenses.reduce((sum, e) => {
      const participant = e.participants.find((p) => p.userId === req.user!.id);
      return sum + (participant && !participant.isPaid ? participant.share : 0);
    }, 0);

    // Category breakdown
    const billsByCategory = bills.reduce(
      (acc, b) => {
        acc[b.category] = (acc[b.category] || 0) + b.amount;
        return acc;
      },
      {} as Record<string, number>,
    );

    const billsByStatus = bills.reduce(
      (acc, b) => {
        acc[b.status] = (acc[b.status] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>,
    );

    sendSuccess(res, {
      summary: {
        monthlyBudget: budget?.amount || 0,
        totalSpent,
        pending: billDues + expenseDues,
        settled: totalSpent - (billDues + expenseDues),
        percentageSpent: budget?.amount
          ? (totalSpent / budget.amount) * 100
          : 0,
      },
      bills: {
        byCategory: billsByCategory,
        byStatus: billsByStatus,
        recent: bills.slice(0, 5),
      },
      expenses: {
        byCategory: expenses.reduce(
          (acc, e) => {
            acc[e.category] = (acc[e.category] || 0) + e.amount;
            return acc;
          },
          {} as Record<string, number>,
        ),
        total: totalExpenseAmount,
      },
      transactions,
      userDues: {
        dues: [...bills.flatMap((b) => b.splits.filter((s) => !s.isPaid))],
        totalDue: billDues + expenseDues,
      },
    });
  },
);

// Create unified expense
export const createExpense = asyncHandler(
  async (req: Request, res: Response) => {
    const {
      flatId,
      type,
      title,
      description,
      amount,
      category,
      dueDate,
      participants,
    } = req.body;
    const userId = req.user!.id;

    if (req.user!.flatId !== flatId) {
      throw new AppError("You are not a member of this flat", 403);
    }

    // Get flat members for equal split
    const flat = await prisma.flat.findUnique({
      where: { id: flatId },
      include: { members: true },
    });

    if (!flat) {
      throw new AppError("Flat not found", 404);
    }

    // Calculate participant shares
    let expenseParticipants: { userId: string; share: number }[] = [];

    if (type === "split" && participants) {
      expenseParticipants = participants;
    } else {
      // Equal split
      const share = amount / flat.members.length;
      expenseParticipants = flat.members.map((m) => ({
        userId: m.id,
        share,
      }));
    }

    const expense = await prisma.expense.create({
      data: {
        type,
        title,
        description,
        amount,
        category,
        flatId,
        createdById: userId,
        participants: {
          create: expenseParticipants.map((p) => ({
            userId: p.userId,
            share: p.share,
          })),
        },
      },
      include: {
        createdBy: {
          select: { id: true, userName: true },
        },
        participants: {
          include: {
            user: {
              select: { id: true, userName: true },
            },
          },
        },
      },
    });

    sendCreated(res, expense, "Expense created successfully");
  },
);

// Record payment (V2)
export const recordPayment = asyncHandler(
  async (req: Request, res: Response) => {
    const {
      expenseType,
      billSplitIds,
      expenseId,
      participantUserId,
      paymentMethod,
      note,
    } = req.body;
    const userId = req.user!.id;

    if (expenseType === "bill" && billSplitIds) {
      // Handle bill payment - reuse transaction controller logic
      const splits = await prisma.billSplit.findMany({
        where: {
          id: { in: billSplitIds },
          userId,
          isPaid: false,
        },
        include: { bill: true },
      });

      if (splits.length === 0) {
        throw new AppError("No valid unpaid splits found", 404);
      }

      const flatId = splits[0].bill.flatId;
      const totalAmount = splits.reduce((sum, s) => sum + s.amount, 0);

      await prisma.billSplit.updateMany({
        where: { id: { in: billSplitIds } },
        data: { isPaid: true, paidAt: new Date() },
      });

      const transaction = await prisma.transaction.create({
        data: {
          amount: totalAmount,
          type: "bill_payment",
          paymentMethod,
          note,
          flatId,
          fromUserId: userId,
        },
      });

      sendSuccess(
        res,
        { transaction, paidCount: splits.length },
        "Bill payment recorded",
      );
    } else if (expenseType === "expense" && expenseId) {
      // Handle expense payment
      const participant = await prisma.expenseParticipant.findFirst({
        where: {
          expenseId,
          userId: participantUserId || userId,
          isPaid: false,
        },
        include: { expense: true },
      });

      if (!participant) {
        throw new AppError("No valid unpaid expense participant found", 404);
      }

      await prisma.expenseParticipant.update({
        where: { id: participant.id },
        data: { isPaid: true, paidAt: new Date() },
      });

      const transaction = await prisma.transaction.create({
        data: {
          amount: participant.share,
          type: "expense_payment",
          paymentMethod,
          note,
          flatId: participant.expense.flatId,
          fromUserId: userId,
        },
      });

      sendSuccess(res, { transaction }, "Expense payment recorded");
    } else {
      throw new AppError("Invalid payment data", 400);
    }
  },
);

export const getExpenseHistory = asyncHandler(
  async (req: Request, res: Response) => {
    const { flatId } = req.params;
    const { page, limit, status, category, type } = req.query;

    if (req.user!.flatId !== flatId) {
      throw new AppError("You are not a member of this flat", 403);
    }

    const pageNum = parseInt(page as string) || 1;
    const limitNum = parseInt(limit as string) || 20;
    const skip = (pageNum - 1) * limitNum;

    const expenseWhere: any = { flatId };
    if (status) expenseWhere.status = status;
    if (category) expenseWhere.category = category;
    if (type && type !== "bill") expenseWhere.type = type;

    const billWhere: any = { flatId };
    if (status) billWhere.status = status;
    if (category) billWhere.category = category;

    const shouldFetchBills = !type || type === "bill";
    const shouldFetchExpenses = !type || type !== "bill";

    const [expenses, bills, expenseCount, billCount] = await Promise.all([
      shouldFetchExpenses
        ? prisma.expense.findMany({
            where: expenseWhere,
            include: {
              createdBy: {
                select: { id: true, userName: true },
              },
              participants: {
                include: {
                  user: {
                    select: { id: true, userName: true },
                  },
                },
              },
            },
            orderBy: { createdAt: "desc" },
          })
        : [],
      shouldFetchBills
        ? prisma.bill.findMany({
            where: billWhere,
            include: {
              createdBy: {
                select: { id: true, userName: true },
              },
              splits: {
                include: {
                  user: {
                    select: { id: true, userName: true },
                  },
                },
              },
            },
            orderBy: { createdAt: "desc" },
          })
        : [],
      shouldFetchExpenses ? prisma.expense.count({ where: expenseWhere }) : 0,
      shouldFetchBills ? prisma.bill.count({ where: billWhere }) : 0,
    ]);

    const combined = [
      ...expenses.map((e) => ({ ...e, _type: "expense" as const })),
      ...bills.map((b) => ({ ...b, _type: "bill" as const })),
    ].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    const paginatedResults = combined.slice(skip, skip + limitNum);
    const total = expenseCount + billCount;

    sendSuccess(res, { expenses: paginatedResults }, undefined, 200, {
      total,
      page: pageNum,
      limit: limitNum,
      hasMore: skip + limitNum < total,
    });
  },
);
