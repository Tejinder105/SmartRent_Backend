import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { AppError, asyncHandler } from "../middleware/errorHandler";
import { sendSuccess } from "../utils/response";

// Get complete report
export const getCompleteReport = asyncHandler(
  async (req: Request, res: Response) => {
    const { flatId } = req.params;
    const { month } = req.query;

    if (req.user!.flatId !== flatId) {
      throw new AppError("You are not a member of this flat", 403);
    }

    const currentDate = new Date();
    let targetMonth: number;
    let targetYear: number;

    if (month) {
      const [y, m] = (month as string).split("-").map(Number);
      targetYear = y;
      targetMonth = m;
    } else {
      targetMonth = currentDate.getMonth() + 1;
      targetYear = currentDate.getFullYear();
    }

    const startDate = new Date(targetYear, targetMonth - 1, 1);
    const endDate = new Date(targetYear, targetMonth, 0, 23, 59, 59);

    // Fetch all data in parallel
    const [bills, expenses, transactions, budget, members] = await Promise.all([
      prisma.bill.findMany({
        where: { flatId, createdAt: { gte: startDate, lte: endDate } },
        include: {
          splits: {
            include: { user: { select: { id: true, userName: true } } },
          },
          createdBy: { select: { id: true, userName: true } },
        },
      }),
      prisma.expense.findMany({
        where: { flatId, createdAt: { gte: startDate, lte: endDate } },
        include: {
          participants: {
            include: { user: { select: { id: true, userName: true } } },
          },
        },
      }),
      prisma.transaction.findMany({
        where: { flatId, createdAt: { gte: startDate, lte: endDate } },
        include: {
          fromUser: { select: { id: true, userName: true } },
          toUser: { select: { id: true, userName: true } },
        },
      }),
      prisma.budget.findUnique({
        where: {
          flatId_month_year: { flatId, month: targetMonth, year: targetYear },
        },
      }),
      prisma.flat.findUnique({
        where: { id: flatId },
        include: { members: { select: { id: true, userName: true } } },
      }),
    ]);

    // Calculate summary
    const totalBills = bills.reduce((sum, b) => sum + b.amount, 0);
    const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
    const totalSpent = totalBills + totalExpenses;
    const totalPaid = transactions.reduce((sum, t) => sum + t.amount, 0);

    // Category breakdown
    const byCategory = [...bills, ...expenses].reduce(
      (acc, item) => {
        acc[item.category] = (acc[item.category] || 0) + item.amount;
        return acc;
      },
      {} as Record<string, number>,
    );

    // Per member breakdown
    const byMember = members?.members.map((member) => {
      const billDues = bills.reduce((sum, b) => {
        const split = b.splits.find((s) => s.userId === member.id);
        return sum + (split ? split.amount : 0);
      }, 0);

      const billPaid = bills.reduce((sum, b) => {
        const split = b.splits.find((s) => s.userId === member.id && s.isPaid);
        return sum + (split ? split.amount : 0);
      }, 0);

      return {
        userId: member.id,
        userName: member.userName,
        totalDue: billDues,
        totalPaid: billPaid,
        balance: billPaid - billDues,
      };
    });

    sendSuccess(res, {
      month: `${targetYear}-${String(targetMonth).padStart(2, "0")}`,
      summary: {
        totalSpent,
        totalBills,
        totalExpenses,
        totalPaid,
        budget: budget?.amount || 0,
        remaining: (budget?.amount || 0) - totalSpent,
      },
      byCategory,
      byMember,
      bills,
      expenses,
      transactions,
      _metadata: {
        cached: false,
        queriesExecuted: 5,
      },
    });
  },
);

// Get dashboard summary
export const getDashboardSummary = asyncHandler(
  async (req: Request, res: Response) => {
    const { flatId } = req.params;

    if (req.user!.flatId !== flatId) {
      throw new AppError("You are not a member of this flat", 403);
    }

    const currentDate = new Date();
    const startOfMonth = new Date(
      currentDate.getFullYear(),
      currentDate.getMonth(),
      1,
    );
    const endOfMonth = new Date(
      currentDate.getFullYear(),
      currentDate.getMonth() + 1,
      0,
      23,
      59,
      59,
    );

    const [totalBills, pendingBills, totalExpenses, recentTransactions] =
      await Promise.all([
        prisma.bill.aggregate({
          where: { flatId, createdAt: { gte: startOfMonth, lte: endOfMonth } },
          _sum: { amount: true },
          _count: true,
        }),
        prisma.bill.count({
          where: { flatId, status: "pending" },
        }),
        prisma.expense.aggregate({
          where: { flatId, createdAt: { gte: startOfMonth, lte: endOfMonth } },
          _sum: { amount: true },
        }),
        prisma.transaction.findMany({
          where: { flatId },
          orderBy: { createdAt: "desc" },
          take: 5,
          include: {
            fromUser: { select: { userName: true } },
          },
        }),
      ]);

    sendSuccess(res, {
      currentMonth: {
        totalBills: totalBills._sum.amount || 0,
        billCount: totalBills._count,
        totalExpenses: totalExpenses._sum.amount || 0,
        totalSpent:
          (totalBills._sum.amount || 0) + (totalExpenses._sum.amount || 0),
      },
      pendingBillsCount: pendingBills,
      recentTransactions,
    });
  },
);

// Get forecast
export const getForecast = asyncHandler(async (req: Request, res: Response) => {
  const { flatId } = req.params;
  const { months } = req.query;

  if (req.user!.flatId !== flatId) {
    throw new AppError("You are not a member of this flat", 403);
  }

  const monthsToAnalyze = parseInt(months as string) || 3;
  const currentDate = new Date();

  // Get historical data
  const historicalData = [];
  for (let i = 1; i <= 6; i++) {
    const date = new Date(
      currentDate.getFullYear(),
      currentDate.getMonth() - i,
      1,
    );
    const endDate = new Date(
      date.getFullYear(),
      date.getMonth() + 1,
      0,
      23,
      59,
      59,
    );

    const [billTotal, expenseTotal] = await Promise.all([
      prisma.bill.aggregate({
        where: { flatId, createdAt: { gte: date, lte: endDate } },
        _sum: { amount: true },
      }),
      prisma.expense.aggregate({
        where: { flatId, createdAt: { gte: date, lte: endDate } },
        _sum: { amount: true },
      }),
    ]);

    historicalData.push({
      month: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      total: (billTotal._sum.amount || 0) + (expenseTotal._sum.amount || 0),
    });
  }

  // Simple average-based forecast
  const avgSpending =
    historicalData.reduce((sum, d) => sum + d.total, 0) / historicalData.length;

  const forecast = [];
  for (let i = 0; i < monthsToAnalyze; i++) {
    const date = new Date(
      currentDate.getFullYear(),
      currentDate.getMonth() + i + 1,
      1,
    );
    forecast.push({
      month: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      predicted: avgSpending,
      confidence: 0.7 - i * 0.1, // Confidence decreases for future months
    });
  }

  sendSuccess(res, {
    historical: historicalData.reverse(),
    forecast,
    averageMonthlySpending: avgSpending,
    usedML: false,
    _metadata: {
      monthsAnalyzed: historicalData.length,
      _cached: false,
    },
  });
});

// Get category analysis
export const getCategoryAnalysis = asyncHandler(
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

    const [bills, expenses] = await Promise.all([
      prisma.bill.findMany({ where }),
      prisma.expense.findMany({ where }),
    ]);

    const categories = [...bills, ...expenses].reduce(
      (acc, item) => {
        if (!acc[item.category]) {
          acc[item.category] = { total: 0, count: 0, items: [] };
        }
        acc[item.category].total += item.amount;
        acc[item.category].count += 1;
        acc[item.category].items.push({
          id: item.id,
          title: item.title,
          amount: item.amount,
        });
        return acc;
      },
      {} as Record<string, { total: number; count: number; items: any[] }>,
    );

    const categoryArray = Object.entries(categories).map(([name, data]) => ({
      name,
      ...data,
      percentage: 0, // Will calculate below
    }));

    const grandTotal = categoryArray.reduce((sum, c) => sum + c.total, 0);
    categoryArray.forEach((c) => {
      c.percentage = grandTotal > 0 ? (c.total / grandTotal) * 100 : 0;
    });

    sendSuccess(res, {
      categories: categoryArray.sort((a, b) => b.total - a.total),
      grandTotal,
    });
  },
);

// Export report
export const exportReport = asyncHandler(
  async (req: Request, res: Response) => {
    const { flatId } = req.params;
    const { month, format } = req.query;

    if (req.user!.flatId !== flatId) {
      throw new AppError("You are not a member of this flat", 403);
    }

    // For now, return JSON format
    // CSV export would be implemented with proper headers

    const currentDate = new Date();
    let targetMonth: number;
    let targetYear: number;

    if (month) {
      const [y, m] = (month as string).split("-").map(Number);
      targetYear = y;
      targetMonth = m;
    } else {
      targetMonth = currentDate.getMonth() + 1;
      targetYear = currentDate.getFullYear();
    }

    const startDate = new Date(targetYear, targetMonth - 1, 1);
    const endDate = new Date(targetYear, targetMonth, 0, 23, 59, 59);

    const [bills, expenses, transactions] = await Promise.all([
      prisma.bill.findMany({
        where: { flatId, createdAt: { gte: startDate, lte: endDate } },
        include: { createdBy: { select: { userName: true } } },
      }),
      prisma.expense.findMany({
        where: { flatId, createdAt: { gte: startDate, lte: endDate } },
        include: { createdBy: { select: { userName: true } } },
      }),
      prisma.transaction.findMany({
        where: { flatId, createdAt: { gte: startDate, lte: endDate } },
        include: { fromUser: { select: { userName: true } } },
      }),
    ]);

    if (format === "csv") {
      // Generate CSV
      const csvRows = ["Type,Title,Amount,Category,Status,Created By,Date"];

      bills.forEach((b) => {
        csvRows.push(
          `Bill,"${b.title}",${b.amount},${b.category},${b.status},${b.createdBy.userName},${b.createdAt.toISOString()}`,
        );
      });

      expenses.forEach((e) => {
        csvRows.push(
          `Expense,"${e.title}",${e.amount},${e.category},${e.status},${e.createdBy.userName},${e.createdAt.toISOString()}`,
        );
      });

      res.setHeader("Content-Type", "text/csv");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="report-${month || "current"}.csv"`,
      );
      res.send(csvRows.join("\n"));
    } else {
      sendSuccess(res, {
        month: `${targetYear}-${String(targetMonth).padStart(2, "0")}`,
        bills,
        expenses,
        transactions,
      });
    }
  },
);

// Invalidate cache
export const invalidateCache = asyncHandler(
  async (req: Request, res: Response) => {
    const { flatId } = req.params;

    if (req.user!.flatId !== flatId) {
      throw new AppError("You are not a member of this flat", 403);
    }

    // In a production system, this would clear Redis/memory cache
    // For now, just acknowledge the request

    sendSuccess(res, { invalidated: true }, "Cache invalidated successfully");
  },
);
