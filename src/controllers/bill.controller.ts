import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { AppError, asyncHandler } from "../middleware/errorHandler";
import { sendCreated, sendSuccess } from "../utils/response";

// Create a new bill
export const createBill = asyncHandler(async (req: Request, res: Response) => {
  const { flatId } = req.params;
  const {
    title,
    description,
    amount,
    category,
    dueDate,
    splitType,
    customSplits,
  } = req.body;
  const userId = req.user!.id;

  // Verify user is member of flat
  if (req.user!.flatId !== flatId) {
    throw new AppError("You are not a member of this flat", 403);
  }

  // Get flat members
  const flat = await prisma.flat.findUnique({
    where: { id: flatId },
    include: { members: true },
  });

  if (!flat) {
    throw new AppError("Flat not found", 404);
  }

  // Calculate splits
  let splits: { userId: string; amount: number }[] = [];

  if (splitType === "custom" && customSplits) {
    // Custom splits provided
    splits = customSplits;
  } else {
    // Equal split among all members
    const splitAmount = amount / flat.members.length;
    splits = flat.members.map((member) => ({
      userId: member.id,
      amount: splitAmount,
    }));
  }

  // Create bill with splits
  const bill = await prisma.bill.create({
    data: {
      title,
      description,
      amount,
      category,
      dueDate: dueDate ? new Date(dueDate) : null,
      flatId,
      createdById: userId,
      splits: {
        create: splits.map((split) => ({
          userId: split.userId,
          amount: split.amount,
        })),
      },
    },
    include: {
      createdBy: {
        select: { id: true, userName: true, email: true },
      },
      splits: {
        include: {
          user: {
            select: { id: true, userName: true, email: true },
          },
        },
      },
    },
  });

  console.log("✅ Bill created:", bill.title);

  sendCreated(res, bill, "Bill created successfully");
});

// Get all bills for a flat
export const getFlatBills = asyncHandler(
  async (req: Request, res: Response) => {
    const { flatId } = req.params;
    const { status, category } = req.query;

    // Verify user is member of flat
    if (req.user!.flatId !== flatId) {
      throw new AppError("You are not a member of this flat", 403);
    }

    const where: any = { flatId };
    if (status) where.status = status;
    if (category) where.category = category;

    const bills = await prisma.bill.findMany({
      where,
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
    });

    sendSuccess(res, bills);
  },
);

// Get single bill
export const getBill = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const bill = await prisma.bill.findUnique({
    where: { id },
    include: {
      createdBy: {
        select: { id: true, userName: true, email: true },
      },
      splits: {
        include: {
          user: {
            select: { id: true, userName: true, email: true },
          },
        },
      },
    },
  });

  if (!bill) {
    throw new AppError("Bill not found", 404);
  }

  // Verify user is member of flat
  if (req.user!.flatId !== bill.flatId) {
    throw new AppError("Access denied", 403);
  }

  sendSuccess(res, bill);
});

// Update bill
export const updateBill = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { title, description, amount, category, dueDate, status } = req.body;

  const bill = await prisma.bill.findUnique({ where: { id } });

  if (!bill) {
    throw new AppError("Bill not found", 404);
  }

  if (req.user!.flatId !== bill.flatId) {
    throw new AppError("Access denied", 403);
  }

  const updatedBill = await prisma.bill.update({
    where: { id },
    data: {
      title: title ?? bill.title,
      description: description ?? bill.description,
      amount: amount ?? bill.amount,
      category: category ?? bill.category,
      dueDate: dueDate ? new Date(dueDate) : bill.dueDate,
      status: status ?? bill.status,
    },
    include: {
      splits: {
        include: {
          user: {
            select: { id: true, userName: true },
          },
        },
      },
    },
  });

  sendSuccess(res, updatedBill, "Bill updated successfully");
});

// Delete bill
export const deleteBill = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const bill = await prisma.bill.findUnique({ where: { id } });

  if (!bill) {
    throw new AppError("Bill not found", 404);
  }

  if (req.user!.flatId !== bill.flatId) {
    throw new AppError("Access denied", 403);
  }

  await prisma.bill.delete({ where: { id } });

  sendSuccess(res, null, "Bill deleted successfully");
});

// Mark bill as paid
export const markBillPaid = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;

    const bill = await prisma.bill.findUnique({
      where: { id },
      include: { splits: true },
    });

    if (!bill) {
      throw new AppError("Bill not found", 404);
    }

    if (req.user!.flatId !== bill.flatId) {
      throw new AppError("Access denied", 403);
    }

    // Mark all splits as paid
    await prisma.billSplit.updateMany({
      where: { billId: id },
      data: { isPaid: true, paidAt: new Date() },
    });

    // Update bill status
    const updatedBill = await prisma.bill.update({
      where: { id },
      data: { status: "paid" },
      include: {
        splits: {
          include: {
            user: {
              select: { id: true, userName: true },
            },
          },
        },
      },
    });

    sendSuccess(res, updatedBill, "Bill marked as paid");
  },
);

// Get user's dues
export const getUserDues = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user!.id;

  const dues = await prisma.billSplit.findMany({
    where: {
      userId,
      isPaid: false,
    },
    include: {
      bill: {
        include: {
          createdBy: {
            select: { id: true, userName: true },
          },
        },
      },
    },
    orderBy: {
      bill: {
        dueDate: "asc",
      },
    },
  });

  const totalDue = dues.reduce((sum, due) => sum + due.amount, 0);

  sendSuccess(res, {
    dues,
    totalDue,
    count: dues.length,
  });
});

// Scan bill (placeholder for OCR)
export const scanBill = asyncHandler(async (req: Request, res: Response) => {
  // This would integrate with an OCR service like Google Vision, AWS Textract, etc.
  // For now, return a placeholder response

  sendSuccess(
    res,
    {
      extractedData: {
        title: "Scanned Bill",
        amount: 0,
        category: "other",
        description: "Bill scanning feature coming soon",
      },
    },
    "Bill scan placeholder - integrate OCR service",
  );
});
