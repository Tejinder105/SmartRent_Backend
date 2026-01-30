import { PrismaClient } from "@prisma/client";
import { NextFunction, Request, Response } from "express";
import { verifyToken } from "../utils/jwt";
import { AppError } from "./errorHandler";

const prisma = new PrismaClient();

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        userName: string;
        flatId: string | null;
        role: string;
      };
    }
  }
}

export const authenticate = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AppError("Authentication required. Please login.", 401);
    }

    const token = authHeader.split(" ")[1];

    if (!token) {
      throw new AppError("Invalid authentication token.", 401);
    }

    // Verify token
    const decoded = verifyToken(token);

    // Get user from database
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        userName: true,
        flatId: true,
        role: true,
      },
    });

    if (!user) {
      throw new AppError("User not found. Please login again.", 401);
    }

    // Attach user to request
    req.user = user;
    next();
  } catch (error: any) {
    if (error.name === "TokenExpiredError") {
      next(new AppError("Token expired. Please login again.", 401));
    } else if (error.name === "JsonWebTokenError") {
      next(new AppError("Invalid token. Please login again.", 401));
    } else {
      next(error);
    }
  }
};

// Optional auth - doesn't throw if no token
export const optionalAuth = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return next();
    }

    const token = authHeader.split(" ")[1];
    if (!token) {
      return next();
    }

    const decoded = verifyToken(token);
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        userName: true,
        flatId: true,
        role: true,
      },
    });

    if (user) {
      req.user = user;
    }
    next();
  } catch {
    // Ignore token errors for optional auth
    next();
  }
};

// Require flat membership
export const requireFlat = (
  req: Request,
  _res: Response,
  next: NextFunction,
): void => {
  if (!req.user?.flatId) {
    throw new AppError(
      "You must be a member of a flat to perform this action.",
      403,
    );
  }
  next();
};
