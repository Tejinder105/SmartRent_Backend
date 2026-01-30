import cors from "cors";
import express, { Request, Response } from "express";
import helmet from "helmet";
import morgan from "morgan";
import config from "./config";
import { errorHandler } from "./middleware/errorHandler";
import { createApiRouter, createV1Router, createV2Router } from "./routes";

// Create Express app
const app = express();

// ============================================
// Middleware
// ============================================

// Security headers
app.use(helmet());

// CORS configuration
app.use(
  cors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

// Body parsing
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// Request logging
if (config.nodeEnv === "development") {
  app.use(morgan("dev"));
} else {
  app.use(morgan("combined"));
}

// ============================================
// Health Check
// ============================================
app.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    environment: config.nodeEnv,
  });
});

// ============================================
// API Routes
// ============================================

// Default API routes (/api)
app.use("/api", createApiRouter());

// V1 API routes (/api/v1)
app.use("/api/v1", createV1Router());

// V2 API routes (/api/v2)
app.use("/api/v2", createV2Router());

// ============================================
// 404 Handler
// ============================================
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: "Endpoint not found",
  });
});

// ============================================
// Error Handler
// ============================================
app.use(errorHandler);

// ============================================
// Start Server
// ============================================
const startServer = async () => {
  try {
    // Import Prisma to test connection
    const prisma = (await import("./lib/prisma")).default;

    // Test database connection
    await prisma.$connect();
    console.log("✅ Database connected successfully");

    app.listen(config.port, "0.0.0.0", () => {
      console.log("═══════════════════════════════════════════════");
      console.log(`🚀 Smart Rent Backend Server`);
      console.log("═══════════════════════════════════════════════");
      console.log(`📍 Environment: ${config.nodeEnv}`);
      console.log(`🌐 Server running on: http://localhost:${config.port}`);
      console.log(`📡 Health check: http://localhost:${config.port}/health`);
      console.log("═══════════════════════════════════════════════");
      console.log("API Routes:");
      console.log(`  /api        - Default API (auth, flats, bills, etc.)`);
      console.log(`  /api/v1     - V1 API (payments)`);
      console.log(`  /api/v2     - V2 API (expenses, reports)`);
      console.log("═══════════════════════════════════════════════");
    });
  } catch (error) {
    console.error("❌ Failed to start server:", error);
    process.exit(1);
  }
};

startServer();

export default app;
