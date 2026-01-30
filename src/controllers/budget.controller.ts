import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { AppError, asyncHandler } from "../middleware/errorHandler";
import { sendSuccess } from "../utils/response";

// Get current month budget
export const getCurrentBudget = asyncHandler(
  async (req: Request, res: Response) => {
    const { flatId } = req.params;

    if (req.user!.flatId !== flatId) {
      throw new AppError("You are not a member of this flat", 403);
    }

    const currentDate = new Date();
    const month = currentDate.getMonth() + 1;
    const year = currentDate.getFullYear();

    let budget = await prisma.budget.findUnique({
      where: {
        flatId_month_year: {
          flatId,
          month,
          year,
        },
      },
    });

    // If no budget exists, get flat's default monthly budget
    if (!budget) {
      const flat = await prisma.flat.findUnique({
        where: { id: flatId },
      });

      if (flat && flat.monthlyBudget > 0) {
        // Create budget for current month
        budget = await prisma.budget.create({
          data: {
            flatId,
            month,
            year,
            amount: flat.monthlyBudget,
            spent: 0,
          },
        });
      }
    }

    // Calculate spent amount from bills and expenses
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59);

    const [billTotal, expenseTotal] = await Promise.all([
      prisma.bill.aggregate({
        where: {
          flatId,
          createdAt: {
            gte: startDate,
            lte: endDate,
          },
        },
        _sum: { amount: true },
      }),
      prisma.expense.aggregate({
        where: {
          flatId,
          createdAt: {
            gte: startDate,
            lte: endDate,
          },
        },
        _sum: { amount: true },
      }),
    ]);

    const spent =
      (billTotal._sum.amount || 0) + (expenseTotal._sum.amount || 0);

    sendSuccess(res, {
      ...budget,
      spent,
      remaining: budget ? budget.amount - spent : 0,
      percentageUsed:
        budget && budget.amount > 0 ? (spent / budget.amount) * 100 : 0,
    });
  },
);

// Get budget history
export const getBudgetHistory = asyncHandler(
  async (req: Request, res: Response) => {
    const { flatId } = req.params;
    const { limit } = req.query;

    if (req.user!.flatId !== flatId) {
      throw new AppError("You are not a member of this flat", 403);
    }

    const budgets = await prisma.budget.findMany({
      where: { flatId },
      orderBy: [{ year: "desc" }, { month: "desc" }],
      take: limit ? parseInt(limit as string) : 12,
    });

    // Calculate spent for each month
    const budgetsWithSpent = await Promise.all(
      budgets.map(async (budget) => {
        const startDate = new Date(budget.year, budget.month - 1, 1);
        const endDate = new Date(budget.year, budget.month, 0, 23, 59, 59);

        const [billTotal, expenseTotal] = await Promise.all([
          prisma.bill.aggregate({
            where: {
              flatId,
              createdAt: {
                gte: startDate,
                lte: endDate,
              },
            },
            _sum: { amount: true },
          }),
          prisma.expense.aggregate({
            where: {
              flatId,
              createdAt: {
                gte: startDate,
                lte: endDate,
              },
            },
            _sum: { amount: true },
          }),
        ]);

        const spent =
          (billTotal._sum.amount || 0) + (expenseTotal._sum.amount || 0);

        return {
          ...budget,
          spent,
          remaining: budget.amount - spent,
          percentageUsed: budget.amount > 0 ? (spent / budget.amount) * 100 : 0,
        };
      }),
    );

    sendSuccess(res, budgetsWithSpent);
  },
);

// Update/Create budget
export const setBudget = asyncHandler(async (req: Request, res: Response) => {
  const { flatId } = req.params;
  const { amount, month, year } = req.body;

  if (req.user!.flatId !== flatId) {
    throw new AppError("You are not a member of this flat", 403);
  }

  const currentDate = new Date();
  const targetMonth = month || currentDate.getMonth() + 1;
  const targetYear = year || currentDate.getFullYear();

  const budget = await prisma.budget.upsert({
    where: {
      flatId_month_year: {
        flatId,
        month: targetMonth,
        year: targetYear,
      },
    },
    update: { amount },
    create: {
      flatId,
      month: targetMonth,
      year: targetYear,
      amount,
      spent: 0,
    },
  });

  sendSuccess(res, budget, "Budget updated successfully");
});
