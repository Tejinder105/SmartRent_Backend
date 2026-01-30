import crypto from "crypto";
import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { AppError, asyncHandler } from "../middleware/errorHandler";
import { sendCreated, sendSuccess } from "../utils/response";

// Generate unique join code
const generateJoinCode = (): string => {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
};

// Create a new flat
export const createFlat = asyncHandler(async (req: Request, res: Response) => {
  const { name, address, monthlyBudget } = req.body;
  const userId = req.user!.id;

  // Check if user already has a flat
  if (req.user!.flatId) {
    throw new AppError(
      "You are already a member of a flat. Leave your current flat first.",
      400,
    );
  }

  // Generate unique join code
  let joinCode = generateJoinCode();
  let attempts = 0;
  while (await prisma.flat.findUnique({ where: { joinCode } })) {
    joinCode = generateJoinCode();
    attempts++;
    if (attempts > 10) {
      throw new AppError(
        "Failed to generate unique join code. Please try again.",
        500,
      );
    }
  }

  // Create flat and update user
  const flat = await prisma.flat.create({
    data: {
      name,
      address,
      joinCode,
      monthlyBudget: monthlyBudget || 0,
      ownerId: userId,
      members: {
        connect: { id: userId },
      },
    },
    include: {
      owner: {
        select: { id: true, userName: true, email: true },
      },
      members: {
        select: { id: true, userName: true, email: true },
      },
    },
  });

  console.log("✅ Flat created:", flat.name, "Join code:", joinCode);

  sendCreated(res, flat, "Flat created successfully");
});

// Get current user's flat
export const getCurrentFlat = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.user!.id;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        flat: {
          include: {
            owner: {
              select: {
                id: true,
                userName: true,
                email: true,
                avatarUrl: true,
              },
            },
            members: {
              select: {
                id: true,
                userName: true,
                email: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    });

    if (!user?.flat) {
      throw new AppError("You are not a member of any flat", 404);
    }

    // Add computed stats to the response
    const flatWithStats = {
      ...user.flat,
      stats: {
        totalMembers: user.flat.members?.length || 0,
      },
    };

    sendSuccess(res, flatWithStats);
  },
);

// Get flat preview by join code (public)
export const getFlatPreview = asyncHandler(
  async (req: Request, res: Response) => {
    const { joinCode } = req.params;

    const flat = await prisma.flat.findUnique({
      where: { joinCode },
      select: {
        id: true,
        name: true,
        address: true,
        owner: {
          select: { userName: true },
        },
        members: {
          select: { id: true },
        },
      },
    });

    if (!flat) {
      throw new AppError("Flat not found with this join code", 404);
    }

    sendSuccess(res, {
      id: flat.id,
      name: flat.name,
      address: flat.address,
      ownerName: flat.owner.userName,
      memberCount: flat.members.length,
    });
  },
);

// Join a flat
export const joinFlat = asyncHandler(async (req: Request, res: Response) => {
  const { joinCode } = req.body;
  const userId = req.user!.id;

  // Check if user already has a flat
  if (req.user!.flatId) {
    throw new AppError(
      "You are already a member of a flat. Leave your current flat first.",
      400,
    );
  }

  // Find flat
  const flat = await prisma.flat.findUnique({
    where: { joinCode },
    include: {
      members: {
        select: { id: true, userName: true, email: true },
      },
    },
  });

  if (!flat) {
    throw new AppError("Invalid join code", 404);
  }

  // Add user to flat
  await prisma.user.update({
    where: { id: userId },
    data: { flatId: flat.id },
  });

  // Get updated flat
  const updatedFlat = await prisma.flat.findUnique({
    where: { id: flat.id },
    include: {
      owner: {
        select: { id: true, userName: true, email: true },
      },
      members: {
        select: { id: true, userName: true, email: true },
      },
    },
  });

  console.log("✅ User joined flat:", flat.name);

  sendSuccess(res, updatedFlat, "Successfully joined the flat");
});

// Update flat
export const updateFlat = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { name, address, monthlyBudget } = req.body;
  const userId = req.user!.id;

  // Check if user is owner
  const flat = await prisma.flat.findUnique({
    where: { id },
  });

  if (!flat) {
    throw new AppError("Flat not found", 404);
  }

  if (flat.ownerId !== userId) {
    throw new AppError("Only the flat owner can update flat details", 403);
  }

  // Update flat
  const updatedFlat = await prisma.flat.update({
    where: { id },
    data: {
      name: name ?? flat.name,
      address: address ?? flat.address,
      monthlyBudget: monthlyBudget ?? flat.monthlyBudget,
    },
    include: {
      owner: {
        select: { id: true, userName: true, email: true },
      },
      members: {
        select: { id: true, userName: true, email: true },
      },
    },
  });

  sendSuccess(res, updatedFlat, "Flat updated successfully");
});

// Leave flat
export const leaveFlat = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const userId = req.user!.id;

  const flat = await prisma.flat.findUnique({
    where: { id },
    include: { members: true },
  });

  if (!flat) {
    throw new AppError("Flat not found", 404);
  }

  // Check if user is a member
  const isMember = flat.members.some((m) => m.id === userId);
  if (!isMember) {
    throw new AppError("You are not a member of this flat", 400);
  }

  // Owner cannot leave, must delete or transfer ownership
  if (flat.ownerId === userId) {
    throw new AppError(
      "As the owner, you cannot leave the flat. Delete the flat or transfer ownership.",
      400,
    );
  }

  // Remove user from flat
  await prisma.user.update({
    where: { id: userId },
    data: { flatId: null },
  });

  sendSuccess(res, null, "Successfully left the flat");
});

// Delete flat
export const deleteFlat = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const userId = req.user!.id;

  const flat = await prisma.flat.findUnique({
    where: { id },
  });

  if (!flat) {
    throw new AppError("Flat not found", 404);
  }

  if (flat.ownerId !== userId) {
    throw new AppError("Only the flat owner can delete the flat", 403);
  }

  // Remove all members from flat first
  await prisma.user.updateMany({
    where: { flatId: id },
    data: { flatId: null },
  });

  // Delete flat (cascades to bills, expenses, etc.)
  await prisma.flat.delete({
    where: { id },
  });

  sendSuccess(res, null, "Flat deleted successfully");
});

// Get flat members
export const getFlatMembers = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;

    const flat = await prisma.flat.findUnique({
      where: { id },
      include: {
        members: {
          select: {
            id: true,
            userName: true,
            email: true,
            avatarUrl: true,
            role: true,
          },
        },
        owner: {
          select: {
            id: true,
            userName: true,
            email: true,
          },
        },
      },
    });

    if (!flat) {
      throw new AppError("Flat not found", 404);
    }

    sendSuccess(res, {
      members: flat.members,
      ownerId: flat.owner.id,
    });
  },
);

// Add dummy members for testing
export const addDummyMembers = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const userId = req.user!.id;

    const flat = await prisma.flat.findUnique({
      where: { id },
      include: { members: true },
    });

    if (!flat) {
      throw new AppError("Flat not found", 404);
    }

    // Only allow if user is a member
    const isMember = flat.members.some((m) => m.id === userId);
    if (!isMember) {
      throw new AppError("You are not a member of this flat", 403);
    }

    const dummyUsers = [
      {
        name: "Alice Johnson",
        email: `alice_${Date.now()}@test.com`,
        avatarUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=Alice",
      },
      {
        name: "Bob Smith",
        email: `bob_${Date.now()}@test.com`,
        avatarUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=Bob",
      },
      {
        name: "Charlie Brown",
        email: `charlie_${Date.now()}@test.com`,
        avatarUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=Charlie",
      },
    ];

    // Hardcoding a hash for "password123" (bcrypt cost 10)
    const hashedPassword =
      "$2a$10$X7.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1";

    // Create users and add to flat
    for (const u of dummyUsers) {
      await prisma.user.create({
        data: {
          userName: u.name,
          email: u.email,
          password: hashedPassword,
          avatarUrl: u.avatarUrl,
          flatId: flat.id,
        },
      });
    }

    sendSuccess(res, null, "Added 3 dummy members successfully");
  },
);
