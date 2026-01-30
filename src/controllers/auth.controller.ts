import { Request, Response } from "express";
import prisma from "../lib/prisma";
import { AppError, asyncHandler } from "../middleware/errorHandler";
import { generateTokenPair } from "../utils/jwt";
import { comparePassword, hashPassword } from "../utils/password";
import { sendCreated, sendSuccess } from "../utils/response";

// Register new user
export const register = asyncHandler(async (req: Request, res: Response) => {
  const { userName, email, password } = req.body;

  // Check if user exists
  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (existingUser) {
    throw new AppError("Email already registered", 400);
  }

  // Hash password
  const hashedPassword = await hashPassword(password);

  // Create user
  const user = await prisma.user.create({
    data: {
      userName,
      email,
      password: hashedPassword,
    },
    select: {
      id: true,
      email: true,
      userName: true,
      flatId: true,
      role: true,
      createdAt: true,
    },
  });

  // Generate tokens
  const tokens = generateTokenPair({ userId: user.id, email: user.email });

  console.log("✅ User registered:", user.email);

  sendCreated(
    res,
    {
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    },
    "Registration successful",
  );
});

// Login user
export const login = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body;

  // Find user
  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) {
    throw new AppError("Invalid email or password", 401);
  }

  // Check password
  const isValidPassword = await comparePassword(password, user.password);

  if (!isValidPassword) {
    throw new AppError("Invalid email or password", 401);
  }

  // Generate tokens
  const tokens = generateTokenPair({ userId: user.id, email: user.email });

  console.log("✅ User logged in:", user.email);

  sendSuccess(
    res,
    {
      user: {
        id: user.id,
        email: user.email,
        userName: user.userName,
        flatId: user.flatId,
        role: user.role,
      },
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    },
    "Login successful",
  );
});

// Get current user
export const getCurrentUser = asyncHandler(
  async (req: Request, res: Response) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        email: true,
        userName: true,
        avatarUrl: true,
        flatId: true,
        role: true,
        createdAt: true,
        flat: {
          select: {
            id: true,
            name: true,
            joinCode: true,
          },
        },
      },
    });

    if (!user) {
      throw new AppError("User not found", 404);
    }

    sendSuccess(res, user);
  },
);

// Logout user
export const logout = asyncHandler(async (req: Request, res: Response) => {
  // In a stateless JWT system, logout is handled client-side
  // For a more robust solution, implement token blacklisting
  console.log("✅ User logged out:", req.user?.email);
  sendSuccess(res, null, "Logged out successfully");
});
